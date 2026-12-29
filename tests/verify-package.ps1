param([Parameter(Mandatory)][ValidatePattern('^release-[0-9a-f]{10}$')][string]$Candidate)
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot\..\..\..").Path
. "$root\Tools\Use-HeyNerd.ps1"
$work=Join-Path $root "Cache\Rendering\EditsPackaging\$Candidate"
$release=Join-Path $work 'share'
$zip=Get-ChildItem -LiteralPath $release -Filter '*.zip' -File
$setup=Get-ChildItem -LiteralPath $release -Filter '* Setup.exe' -File
$qa=Join-Path $work ('qa-'+[guid]::NewGuid().ToString('N').Substring(0,6))
$portable=Join-Path $qa 'Unpacked laptop'
$official='ffmpeg-9.1-essentials_build.zip'
[void][IO.Directory]::CreateDirectory($qa)
Write-Host "Package test in $qa"
function Invoke-EditsTest([string]$Exe,[string]$Argument,[int]$Expected=0) {
    $proc=Start-Process -FilePath $Exe -ArgumentList $Argument -WorkingDirectory (Split-Path -Parent $Exe) -Wait -PassThru -WindowStyle Hidden
    if($proc.ExitCode -ne $Expected){throw "$Argument returned $($proc.ExitCode) instead of $Expected"}
}
foreach ($file in @($zip,$setup)) {
    $line=(Get-FileHash -LiteralPath $file.FullName).Hash.ToLowerInvariant()+'  '+$file.Name
    if((Get-Content -LiteralPath "$release\SHA256SUMS.txt") -notcontains $line){throw "Wrong hash for $file"}
}
Copy-Item -LiteralPath $setup.FullName -Destination "$qa\Setup.exe"
Invoke-EditsTest "$qa\Setup.exe" '--verify-package'
$verified=Get-ChildItem -LiteralPath $qa -Directory -Filter 'Verified-*'
$installed=Join-Path $verified.FullName 'HeyNerdEdits'
$shortcut=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $verified.FullName 'Hey Nerd Edits.lnk'))
if($shortcut.TargetPath -ne "$installed\Hey Nerd Edits.exe" -or $shortcut.WorkingDirectory -ne $installed) {throw 'Wrong shortcut target'}
[IO.Compression.ZipFile]::ExtractToDirectory($zip.FullName,$portable)
foreach($dir in @($installed,$portable)) {
    $flag=if($dir -eq $installed){'installed.flag'}else{'portable.flag'}
    $expected=@('Hey Nerd Edits.exe','SetupTools.exe','Readme.txt','ThirdPartyNotices.txt','OptionalFeatures.py','examples\Last ride.mp4','examples\last-ride.jpg',$flag)
    $found=Get-ChildItem -LiteralPath $dir -Recurse -Force -File | ForEach-Object {[IO.Path]::GetRelativePath($dir,$_.FullName)}
    if(Compare-Object -ReferenceObject $expected -DifferenceObject $found){throw "Unexpected package contents in $dir"}
    foreach($name in $expected) {
        if((Get-FileHash -LiteralPath "$dir\$name").Hash -ne (Get-FileHash -LiteralPath "$work\payload\$name").Hash){throw "Wrong $name"}
    }
    if((Get-FileHash -LiteralPath "$dir\Hey Nerd Edits.exe").Hash -ne (Get-FileHash -LiteralPath "$root\Runtime\HeyNerdEdits\Hey Nerd Edits.exe").Hash){throw 'Binary mismatch'}
}
Write-Host 'Verified install, locked-file rollback, update, shortcut, safe removal, reinstall, exact eight-file contents and editor parity.'
Invoke-EditsTest "$qa\Setup.exe" '--preview'
Invoke-EditsTest "$installed\SetupTools.exe" '--check'
$previous=$env:Path
try {
    $env:Path="$env:windir\System32;$env:windir"
    Invoke-EditsTest "$portable\SetupTools.exe" '--check' 2
    Invoke-EditsTest "$portable\SetupTools.exe" '--preview'
    # A damaged archive must be rejected before any executable is extracted.
    [IO.File]::WriteAllText("$portable\$official",'bad archive')
    Invoke-EditsTest "$portable\SetupTools.exe" '--prepare-local-media' 1
    if(Test-Path -LiteralPath "$portable\Workspace\Runtime\Media\ffmpeg.exe"){throw 'Damaged package was accepted'}
    Copy-Item -LiteralPath "$root\Cache\Downloads\Edits\$official" -Destination "$portable\$official" -Force
    Invoke-EditsTest "$portable\SetupTools.exe" '--prepare-local-media'
    Invoke-EditsTest "$portable\SetupTools.exe" '--check'
} finally { $env:Path=$previous }
Write-Output "Video tools verified without system FFmpeg. Portable folder $portable"
Write-Output "Installer payload $installed"
