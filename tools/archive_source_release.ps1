param([Parameter(Mandatory=$true)][string]$ReleaseRoot,[Parameter(Mandatory=$true)][string]$SourceCommit)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
if($SourceCommit -notmatch '^[0-9a-f]{40}$'){throw 'Use a full Git commit ID'}
$version=(& git -C $root show "${SourceCommit}:studio/VERSION" | Out-String).Trim()
if($LASTEXITCODE -or $version -notmatch '^[0-9]+\.[0-9]+\.[0-9]+(-preview\.[0-9]+)?$'){throw 'Invalid Studio version in commit'}
$output=(Resolve-Path -LiteralPath $ReleaseRoot).Path
$manifest=Get-Content -LiteralPath (Join-Path $output 'TimbreDeck/build.json') -Raw | ConvertFrom-Json
if($manifest.version -ne $version -or $manifest.sourceCommit -ne $SourceCommit){throw 'Source and portable builds do not match'}
$prefix="TimbreDeck-$version-source"
$name="$prefix.zip"
$archive=Join-Path $output $name
if(Test-Path -LiteralPath $archive){throw "Archive already exists: $archive"}
& git -C $root archive --format=zip "--prefix=$prefix/" "--output=$archive" $SourceCommit
if($LASTEXITCODE){throw 'Source archive failed'}
$zip=[IO.Compression.ZipFile]::OpenRead($archive)
try {
  $paths=@($zip.Entries | Where-Object Name | ForEach-Object {$_.FullName})
  if($paths | Where-Object {$_ -notlike "$prefix/*" -or $_ -match '(?i)\.(exe|dll|msi|ckpt|pth|safetensors|onnx)$|/(StudioData|AI-Inbox|AI-Exports|maintenance)/'}){throw 'Unexpected compiled program, model or work data in source archive'}
  $audio=@($paths | Where-Object {$_ -match '(?i)\.(wav|mp3|m4a|aac|ogg|flac|mp4|mov)$'})
  if($audio.Count -ne 1 -or $audio[0] -cne "$prefix/docs/examples/2B/reference.wav"){throw 'Unexpected demonstration media in source archive'}
  foreach($path in @('go.mod','studio/main.go','tools/td_agent.py','Open-TimbreDeck.cmd','docs/BUILD-FROM-SOURCE.zh-HK.md')){
    if(!$zip.GetEntry("$prefix/$path")){throw "Source archive missing $path"}
  }
  $reader=[IO.StreamReader]::new($zip.GetEntry("$prefix/studio/VERSION").Open())
  try{if($reader.ReadToEnd().Trim() -ne $version){throw 'Source archive version mismatch'}}finally{$reader.Dispose()}
} finally {$zip.Dispose()}
$hash=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
Add-Content -LiteralPath (Join-Path $output 'SHA256SUMS.txt') -Value "$hash  $name" -Encoding ascii
"PASS: source archive $name matches portable version and commit $SourceCommit; SHA256 $hash"
