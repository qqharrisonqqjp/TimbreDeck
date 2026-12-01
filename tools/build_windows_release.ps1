param([Parameter(Mandatory=$true)][string]$OutputRoot,[string]$FreezerPython="python",[string]$SourceCommit="")
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$output=[IO.Path]::GetFullPath($OutputRoot)
if (Test-Path -LiteralPath $output) { throw "Use a new output directory: $output" }

# Derive the ID from the build inputs, not from HEAD alone.
$demo=@('docs/examples/2B/profile.json','docs/examples/2B/reference.wav')
$inputs=@('go.mod','studio/VERSION','tools/portable-requirements.txt')+$demo
$inputs+=Get-ChildItem -LiteralPath (Join-Path $root 'studio'),(Join-Path $root 'cmd'),(Join-Path $root 'tools') -Recurse -File |
  Where-Object { $_.Extension -in '.go','.py','.js','.html','.css','.svg','.ps1' } |
  ForEach-Object { [IO.Path]::GetRelativePath($root,$_.FullName).Replace('\','/') }
# Windows Git may check text out with CRLF. Represent the same logical inputs
# with one build ID, while retaining byte hashes for every packaged file below.
$sha=[Security.Cryptography.SHA256]::Create()
try {
  $ledger=($inputs | Sort-Object -Unique | ForEach-Object {
    $rel=$_
    $path=Join-Path $root $rel
    if ([IO.Path]::GetExtension($path) -eq '.wav') {
      $fileHash=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
    } else {
      $normalized=[IO.File]::ReadAllText($path).Replace("`r`n","`n")
      $fileHash=[Convert]::ToHexString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($normalized))).ToLowerInvariant()
    }
    $rel+':'+$fileHash
  }) -join "`n"
  $digest=[Convert]::ToHexString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($ledger))).ToLowerInvariant()
} finally {$sha.Dispose()}
$id=$digest.Substring(0,12)
$version=(Get-Content -LiteralPath (Join-Path $root 'studio/VERSION') -Raw).Trim()
if ($version -notmatch '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-preview\.(0|[1-9][0-9]*))?$') { throw "Invalid Studio version" }
$stage=Join-Path $output 'TimbreDeck'
[IO.Directory]::CreateDirectory((Join-Path $stage 'tools')) | Out-Null
[IO.Directory]::CreateDirectory((Join-Path $stage 'docs')) | Out-Null
[IO.Directory]::CreateDirectory((Join-Path $stage 'docs/examples/2B')) | Out-Null
$pythonLicense = & $FreezerPython -c 'import sys, pathlib; print(pathlib.Path(sys.base_prefix) / "LICENSE.txt")'
if($LASTEXITCODE -or !(Test-Path -LiteralPath $pythonLicense -PathType Leaf)){throw 'Build Python or its redistribution license is missing.'}
$freezerVersion = & $FreezerPython -m PyInstaller --version
if($LASTEXITCODE -or $freezerVersion -ne '6.22.3'){throw 'Install tools/portable-requirements.txt in the dedicated build Python environment.'}
Push-Location $root
try {
  & go build -buildvcs=false -trimpath -ldflags "-s -w -X main.buildID=$id" -o (Join-Path $stage 'Start.exe') ./studio
  if($LASTEXITCODE){throw "Studio build failed: $LASTEXITCODE"}
  & go build -buildvcs=false -trimpath -ldflags '-s -w' -o (Join-Path $stage 'TimbreDeck-AI.exe') ./cmd/td-agent
  if($LASTEXITCODE){throw "Launcher build failed: $LASTEXITCODE"}
  & go build -buildvcs=false -trimpath -ldflags "-s -w -H=windowsgui -X main.desktopEntry=desktop" -o (Join-Path $stage "TimbreDeck.exe") ./cmd/td-agent
  if($LASTEXITCODE){throw "Desktop entry build failed: $LASTEXITCODE"}
  $work=Join-Path $output "freezer-work"
  [IO.Directory]::CreateDirectory($work) | Out-Null
  & $FreezerPython -m PyInstaller --onefile --console --noupx --noconfirm --python-option "X utf8" --name TimbreDeck-AI-Worker --distpath (Join-Path $stage "tools") --workpath (Join-Path $work "build") --specpath $work (Join-Path $root "tools/td_worker.py")
  if($LASTEXITCODE){throw "Compiled AI worker build failed: $LASTEXITCODE"}
} finally {Pop-Location}

foreach($file in (@('README.md','docs/WORKSTATION.zh-HK.md','docs/AI.zh-HK.md')+$demo)){
  Copy-Item -LiteralPath (Join-Path $root $file) -Destination (Join-Path $stage $file)
}
Copy-Item -LiteralPath $pythonLicense -Destination (Join-Path $stage 'docs/PYTHON-LICENSE.txt')
$manifest=[ordered]@{version=$version;id=$id;inputSHA256=$digest;files=[ordered]@{}}
if($SourceCommit){if($SourceCommit -notmatch '^[0-9a-f]{40}$'){throw 'Invalid source commit'};$manifest.sourceCommit=$SourceCommit}
$allow=@('TimbreDeck.exe','README.md','docs/WORKSTATION.zh-HK.md','docs/AI.zh-HK.md','docs/PYTHON-LICENSE.txt','Start.exe','TimbreDeck-AI.exe','tools/TimbreDeck-AI-Worker.exe')+$demo
foreach($file in $allow) {
  $manifest.files[$file]=(Get-FileHash -LiteralPath (Join-Path $stage $file) -Algorithm SHA256).Hash.ToLowerInvariant()
}
$manifest | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $stage 'build.json') -Encoding utf8NoBOM
$zip=Join-Path $output 'TimbreDeck-Windows-x64.zip'
Compress-Archive -LiteralPath $stage -DestinationPath $zip
"$((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant())  TimbreDeck-Windows-x64.zip" | Set-Content -LiteralPath (Join-Path $output 'SHA256SUMS.txt') -Encoding ascii
"PACKAGED $version + $id"
