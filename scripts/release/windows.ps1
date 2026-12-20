$ErrorActionPreference = 'Stop'
$packages = @(Get-ChildItem src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/*-setup.exe)
if ($packages.Count -ne 1) { throw 'Expected one installer' }
$installer = (Copy-Item $packages[0] out/account-manager-windows-x64-setup.exe -PassThru).FullName
$root = Join-Path $env:RUNNER_TEMP (New-Guid)
$foreign = "$root\upstream"
$fork = "$root\fork"
$keyPath = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\叠号'
$registry = "HKCU:\$keyPath"
$shortcut = "$env:USERPROFILE\Desktop\叠号.lnk"
$data = "$env:APPDATA\com.ldjx.accountmanager"
foreach ($item in @($registry,$shortcut,$data)) {
  if (Test-Path $item) { throw 'Expected clean runner' }
}
$files = @("$foreign\app.exe",$shortcut,"$data\sentinel")
function Invoke-Setup($path,$arguments,$expected) {
  $proc = Start-Process $path -ArgumentList $arguments -PassThru
  if (!$proc.WaitForExit(180000)) {
    $proc.Kill($true)
    throw 'Installer exceeded the 180 second deadline'
  }
  Write-Host "release Windows setup expected=$expected actual=$($proc.ExitCode)"
  if ($proc.ExitCode -ne $expected) { throw "Setup returned $($proc.ExitCode), expected $expected" }
}
try {
  New-Item -ItemType Directory -Path $foreign,$data | Out-Null
  $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($keyPath)
  try { $key.SetValue('', 'sentinel') } finally { $key.Dispose() }
  foreach ($file in $files) { Set-Content $file sentinel }
  Invoke-Setup $installer "/S /D=$foreign" 32
  Invoke-Setup $installer "/S /D=$fork" 0
  Invoke-Setup $installer "/S /UPDATE /D=$fork" 0
  # Passive same-version reinstall takes the uninstall-first branch, unlike /UPDATE.
  Set-Content "$fork\README.txt" sentinel
  $registration = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Diehao Fork'
  Set-ItemProperty -LiteralPath $registration -Name PreviousInstall -Value sentinel
  Invoke-Setup $installer "/P /D=$fork" 0
  if ((Get-Content "$fork\README.txt") -ne 'sentinel') { throw 'Lost user file during reinstall' }
  if ($null -ne (Get-Item -LiteralPath $registration).GetValue('PreviousInstall')) {
    throw 'The previous installation was not removed'
  }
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
  foreach ($item in @($shortcut,$registry,$data,$root)) {
    if (Test-Path -LiteralPath $item) { Remove-Item -LiteralPath $item -Recurse -Force }
  }
}
