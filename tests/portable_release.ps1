param([Parameter(Mandatory=$true)][string]$ReleaseRoot,[Parameter(Mandatory=$true)][string]$TestData,[string]$ExpectedVersion="")
$ErrorActionPreference='Stop'
if(Test-Path -LiteralPath $TestData){throw 'Use a new test data folder'}
$zip=Join-Path $ReleaseRoot 'TimbreDeck-Windows-x64.zip'
$expectedHash=((Get-Content -LiteralPath (Join-Path $ReleaseRoot 'SHA256SUMS.txt') -Raw).Trim() -split '\s+')[0]
if((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $expectedHash){throw 'ZIP hash mismatch'}
$allowed=@('TimbreDeck.exe','Start.exe','TimbreDeck-AI.exe','tools/TimbreDeck-AI-Worker.exe',
  'README.md','docs/WORKSTATION.zh-HK.md','docs/AI.zh-HK.md','docs/PYTHON-LICENSE.txt',
  'docs/examples/2B/profile.json','docs/examples/2B/reference.wav')
$payload=[IO.Compression.ZipFile]::OpenRead($zip)
try {
  $names=@($payload.Entries | Where-Object {$_.Name} | ForEach-Object { $_.FullName.Replace('\','/') })
  $expected=@(($allowed+@('build.json')) | ForEach-Object {'TimbreDeck/'+$_})
  if(Compare-Object ($expected | Sort-Object) ($names | Sort-Object) -CaseSensitive){throw 'Unexpected file in portable ZIP'}
} finally {$payload.Dispose()}
$extracted=Join-Path $TestData '可攜式 Windows 驗收'
Expand-Archive -LiteralPath $zip -DestinationPath $extracted
$stage=Join-Path $extracted 'TimbreDeck'
$manifest=Get-Content -LiteralPath (Join-Path $stage 'build.json') -Raw | ConvertFrom-Json
if($ExpectedVersion -and $manifest.version -ne $ExpectedVersion){throw 'Unexpected version in portable manifest'}
if(Compare-Object ($allowed|Sort-Object) ($manifest.files.PSObject.Properties.Name|Sort-Object) -CaseSensitive){
  throw 'Manifest does not match the executable-only package allowlist'
}
foreach($item in $manifest.files.PSObject.Properties){
  $local=Join-Path $stage $item.Name
  if((Get-FileHash -Algorithm SHA256 -LiteralPath $local).Hash -ne $item.Value){throw "Hash mismatch: $local"}
}
'PASS: ZIP checksum, four executables, no loose source or installer, and only the 2B demonstration audio'
$prior=@{}
foreach($key in @('TD_STUDIO_DATA','PATH','APPDATA','TIMBREDECK_ASR_ASSETS','TIMBREDECK_CLEAN_ASSETS','TIMBREDECK_STS_ASSETS')){
  $prior[$key]=[Environment]::GetEnvironmentVariable($key,'Process')
}
try{
  # Force default portable layout and remove all system Python discovery paths.
  foreach($key in $prior.Keys){[Environment]::SetEnvironmentVariable($key,$null,'Process')}
  $env:PATH="$env:WINDIR\System32;$env:WINDIR"
  $env:APPDATA=Join-Path $TestData 'empty-appdata'
  [IO.Directory]::CreateDirectory($env:APPDATA) | Out-Null
  if(Get-Command python.exe -ErrorAction SilentlyContinue){throw 'Test PATH must not contain Python'}
  $data=Join-Path $stage 'StudioData'
  $exe=Join-Path $stage 'TimbreDeck-AI.exe'
  $layout=& $exe launcher-info | ConvertFrom-Json
  if($LASTEXITCODE -or $layout.Data -ne $data -or $layout.Studio -ne (Join-Path $stage 'Start.exe')){
    throw 'Default launcher layout is not portable'
  }
  $deskArgs=@('--print-url')
  $visible=& (Join-Path $stage 'TimbreDeck.exe') @deskArgs | ConvertFrom-Json
  if($LASTEXITCODE -or !$visible.ok){throw 'Compiled desktop entry did not start Studio'}
  $headless=& $exe ensure-running | ConvertFrom-Json
  if($LASTEXITCODE -or !$headless.ok -or $headless.url -ne $visible.url){throw 'CLI launched a second Studio'}
  $browser=Invoke-RestMethod -Uri ($visible.url+'/api/state') -TimeoutSec 10
  $ai=& $exe status | ConvertFrom-Json
  if($LASTEXITCODE -or $browser.build.id -ne $manifest.id -or $ai.build.id -ne $manifest.id -or
     $browser.build.version -ne $manifest.version -or $ai.build.version -ne $manifest.version){
    throw 'Studio and CLI do not match the packaged build'
  }
  "PASS: extracted TimbreDeck.exe and CLI share 1 process; $($ai.build.version) + $($ai.build.id); no system Python"
  $caps=& $exe capabilities | ConvertFrom-Json
  if($LASTEXITCODE -or !$caps.ok){throw 'Portable CLI capabilities failed'}
  $messages=@(
    '{"jsonrpc":"2.0","method":"initialize","id":1,"params":{"protocolVersion":"2025-11-25"}}',
    '{"jsonrpc":"2.0","method":"notifications/initialized"}',
    '{"jsonrpc":"2.0","method":"tools/list","id":2}',
    '{"jsonrpc":"2.0","method":"tools/call","id":3,"params":{"name":"timbredeck_status","arguments":{}}}'
  )
  $reply=@($messages | & $exe mcp | ForEach-Object {$_|ConvertFrom-Json})
  if($LASTEXITCODE){throw 'Packaged MCP failed to open'}
  $tools=($reply | Where-Object id -eq 2).result.tools
  $mcpClean=($tools | Where-Object name -eq 'timbredeck_clean').inputSchema.properties.mode.enum
  $mcpDataset=($tools | Where-Object name -eq 'timbredeck_dataset').inputSchema.properties.clean_mode.enum
  $status=($reply | Where-Object id -eq 3).result
  if(!$mcpClean -or !$mcpDataset -or (Compare-Object $caps.cleaningModes $mcpClean) -or
     (Compare-Object $caps.datasetOptions.cleanModes $mcpDataset) -or !$status -or $status.isError -or
     !$status.structuredContent.ok -or $status.structuredContent.build.id -ne $manifest.id){
    throw 'Studio, CLI and compiled MCP did not agree'
  }
  'PASS: compiled CLI and MCP capabilities agree, including an actual MCP status call'
}finally{
  if($visible.url -match '^http://127\.0\.0\.1:\d+$'){
    try{
      Invoke-RestMethod -Method Post -Uri ($visible.url+'/api/studio/exit') -Headers @{'X-TimbreDeck'='1';Origin=$visible.url} -TimeoutSec 5 | Out-Null
    }catch{
      $sessionFile=Join-Path $data 'cache/agent-session.json'
      if(Test-Path -LiteralPath $sessionFile){
        $session=Get-Content -LiteralPath $sessionFile -Raw | ConvertFrom-Json
        $process=Get-Process -Id $session.pid -ErrorAction SilentlyContinue
        if($process -and $process.Path -eq (Join-Path $stage 'Start.exe')){Stop-Process -Id $process.Id -ErrorAction SilentlyContinue}
      }
    }
  }
  foreach($key in $prior.Keys){[Environment]::SetEnvironmentVariable($key,$prior[$key],'Process')}
}
