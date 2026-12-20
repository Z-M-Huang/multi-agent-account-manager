$ErrorActionPreference = 'Stop'
$packages = @(Get-ChildItem src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/*-setup.exe)
if ($packages.Count -ne 1) { throw 'Expected one installer' }
$installer = (Copy-Item $packages[0] out/account-manager-windows-x64-setup.exe -PassThru).FullName
$root = Join-Path $env:RUNNER_TEMP (New-Guid)
$foreign = "$root\upstream"
$fork = "$root\fork"
$registry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\叠号'
$shortcut = "$env:USERPROFILE\Desktop\叠号.lnk"
$data = "$env:APPDATA\com.ldjx.accountmanager"
foreach ($item in @($registry,$shortcut,$data)) {
  if (Test-Path $item) { throw 'Expected clean runner' }
}
New-Item -ItemType Directory -Path $foreign,$data | Out-Null
New-Item $registry -Value sentinel | Out-Null
$files = @("$foreign\app.exe",$shortcut,"$data\sentinel")
foreach ($file in $files) { Set-Content $file sentinel }
function Invoke-Setup($path,$arguments,$expected) {
  $proc = Start-Process $path -ArgumentList $arguments -PassThru -Wait
  if ($proc.ExitCode -ne $expected) { throw "Setup returned $($proc.ExitCode), expected $expected" }
}
try {
  Invoke-Setup $installer "/S /D=$foreign" 32
  Invoke-Setup $installer "/S /D=$fork" 0
  Invoke-Setup $installer "/S /UPDATE /D=$fork" 0
  if (!(Test-Path "$fork\diehao-fork.exe")) { throw 'Missing fork executable' }
  if ((Get-Item "$fork\diehao-fork.exe").VersionInfo.ProductVersion -notlike "$env:VERSION*") { throw 'Wrong Windows version' }
  git diff --no-index --exit-code src-tauri/legal "$fork\legal"
  if ($LASTEXITCODE) { throw 'Missing legal files' }
  Rename-Item "$fork\.diehao-install.ini" stale.ini
  Invoke-Setup $installer "/S /UPDATE /D=$fork" 32
  Rename-Item "$fork\stale.ini" .diehao-install.ini
  Invoke-Setup "$fork\uninstall.exe" "/S _?=$fork" 0
  if (Test-Path "$fork\diehao-fork.exe") { throw 'Uninstall failed' }
  foreach ($file in $files) { if ((Get-Content $file) -ne 'sentinel') { throw 'Changed sibling' } }
  if ((Get-Item $registry).GetValue('') -ne 'sentinel') { throw 'Changed sibling registration' }
} finally {
  Remove-Item -LiteralPath $shortcut,$registry,$data,$root -Recurse -Force
}
