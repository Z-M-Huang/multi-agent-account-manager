$ErrorActionPreference = 'Stop'
$packages = @(Get-ChildItem src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/*-setup.exe)
if ($packages.Count -ne 1) { throw 'Expected one installer' }
$installer = (Copy-Item $packages[0] out/account-manager-windows-x64-setup.exe -PassThru).FullName
$root = Join-Path $env:RUNNER_TEMP (New-Guid)
$foreign = "$root\foreign"
$app = "$root\Custom Location\Diehao"
$binary = "$app\multi-agent-account-manager.exe"
$uninstall = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
$registration = "$uninstall\叠号"
$product = 'HKCU:\Software\ldjx\叠号'
$folders = @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('Programs'))
$data = @("$env:APPDATA\com.ldjx.accountmanager", "$env:LOCALAPPDATA\com.ldjx.accountmanager", "$env:APPDATA\io.github.z-m-huang.diehao")
$cleanup = @($root,$registration,$product,"$uninstall\Diehao","$uninstall\Diehao Fork") + $data
foreach ($folder in $folders) { $cleanup += @("$folder\叠号.lnk","$folder\Diehao.lnk") }
foreach ($item in $cleanup) {
  if (Test-Path -LiteralPath $item) { throw "Expected clean runner at $item" }
}
function Invoke-Setup($path,$arguments,$expected) {
  $proc = Start-Process $path -ArgumentList $arguments -PassThru
  if (!$proc.WaitForExit(180000)) {
    $proc.Kill($true)
    throw 'Installer exceeded the 180 second deadline'
  }
  Write-Host "release Windows setup expected=$expected actual=$($proc.ExitCode)"
  if ($proc.ExitCode -ne $expected) { throw "Setup returned $($proc.ExitCode), expected $expected" }
}
function Test-Upgrade($from) {
  $log = "$env:APPDATA\com.ldjx.accountmanager\diagnostics.log"
  if (Test-Path $log) { Move-Item $log "$root\$from.log" }
  Invoke-Setup $installer '/P' 0
  $entry = Get-ItemProperty -LiteralPath $registration
  if ($entry.DisplayName -ne 'Diehao' -or $entry.Publisher -ne 'Z-M-Huang' -or
      $entry.DisplayVersion -ne $env:VERSION -or $entry.InstallLocation -ne ('"' + $app + '"') -or
      (Get-Item $product).GetValue('') -ne $app -or (Test-Path "$uninstall\Diehao") -or
      (Test-Path "$uninstall\Diehao Fork")) { throw 'Expected one upgraded Windows installation' }
  if ((Get-FileHash $binary).Hash -eq $original) { throw "Executable from $from was not replaced" }
  # The callback entry point loads the packaged identity and exits without opening a webview.
  Invoke-Setup $binary '--cue-callback cuedev://login' 0
  if (!(Select-String -LiteralPath $log -SimpleMatch 'stage=callback id=com.ldjx.accountmanager root=app_data' -Quiet) -or
      (Test-Path "$env:APPDATA\io.github.z-m-huang.diehao\diagnostics.log")) {
    throw 'Installed app did not use the original profile'
  }
  $shell = New-Object -ComObject WScript.Shell
  foreach ($folder in $folders) {
    if ((Test-Path "$folder\叠号.lnk") -or $shell.CreateShortcut("$folder\Diehao.lnk").TargetPath -ne $binary) {
      throw 'Expected one Diehao shortcut pointing to the upgraded executable'
    }
  }
  foreach ($dir in $data) {
    if ((Get-Content "$dir\sentinel") -ne 'original') { throw 'Upgrade changed user data' }
  }
  Write-Host "release Windows verified upgrade from=$from to=$env:VERSION"
}
try {
  New-Item -ItemType Directory -Path $root,$foreign | Out-Null
  New-Item -ItemType Directory -Path $data | Out-Null
  foreach ($dir in $data) { Set-Content "$dir\sentinel" original }
  Set-Content "$foreign\multi-agent-account-manager.exe" unrelated
  Invoke-Setup $installer "/S /D=$foreign" 32

  # Exercise the published NSIS layout, including its real registry and shortcut values.
  $upstream = "$root\upstream.exe"
  Invoke-WebRequest 'https://github.com/ldjx7/multi-agent-account-manager/releases/download/v0.9.6/account-manager-windows-x64-setup.exe' -OutFile $upstream
  if ((Get-FileHash $upstream).Hash -ne 'f43399effd823c3d85d3a624564a965745e050f7b94c82bf52596772e82026b9') {
    throw 'Unexpected upstream installer digest'
  }
  Invoke-Setup $upstream "/S /D=$app" 0
  $original = (Get-FileHash $binary).Hash
  foreach ($folder in $folders) {
    if (!(Test-Path "$folder\叠号.lnk")) { throw 'Missing upstream shortcut' }
  }
  Set-Content "$app\README.txt" sentinel
  Set-ItemProperty -LiteralPath $registration -Name Publisher -Value unrelated
  Invoke-Setup $installer '/S' 32
  Set-ItemProperty -LiteralPath $registration -Name Publisher -Value ldjx
  Invoke-Setup $installer "/S /D=$foreign" 32
  if ((Get-FileHash $binary).Hash -ne $original) { throw 'Changed unverified installation' }
  Test-Upgrade 'upstream-0.9.6'
  Invoke-Setup $installer '/S /UPDATE' 0
  # Passive same-version reinstall takes the uninstall-first branch, unlike /UPDATE.
  Set-ItemProperty -LiteralPath $registration -Name PreviousInstall -Value sentinel
  Invoke-Setup $installer '/P' 0
  if ((Get-Content "$app\README.txt") -ne 'sentinel') { throw 'Lost user file during reinstall' }
  if ($null -ne (Get-Item -LiteralPath $registration).GetValue('PreviousInstall')) {
    throw 'The previous installation was not removed'
  }
  $info = (Get-Item $binary).VersionInfo
  if ($info.ProductName -ne 'Diehao' -or $info.ProductVersion -notlike "$env:VERSION*") { throw 'Wrong Windows product or version' }
  git diff --no-index --exit-code src-tauri/legal "$app\legal"
  if ($LASTEXITCODE) { throw 'Missing legal files' }
  Rename-Item "$app\.diehao-install.ini" stale.ini
  Invoke-Setup $installer '/S /UPDATE' 32
  Rename-Item "$app\stale.ini" .diehao-install.ini
  Invoke-Setup "$app\uninstall.exe" "/S _?=$app" 0
  if ((Test-Path $binary) -or (Test-Path $registration)) { throw 'Uninstall failed' }
  # The ordinary PR dry run is stamped 1.0.0. Exercise this upgrade on the actual release build.
  $releases = 'https://github.com/Z-M-Huang/multi-agent-account-manager/releases/download'
  $fixtures = @(
    @{ version = '1.0.1'; commit = '51d4486'; sha256 = 'c0574ae5b91ede76f57ae6fa51fea42478082e4876bc83932b586b4f16939d4b' }
    @{ version = '1.0.3'; commit = '600a154'; sha256 = '3d677c516e375fbf8db880f838213c7680f1c283a8bb022b60325eaaf7c0481b' }
  )
  foreach ($fixture in $fixtures) {
    $fromVersion = $fixture.version
    if ([version]$env:VERSION -le [version]$fromVersion) { continue }
    $previous = "$root\previous-$fromVersion.exe"
    $filename = "Diehao-$fromVersion-$($fixture.commit)-windows-x64-setup.exe"
    Invoke-WebRequest "$releases/v$fromVersion/$filename" -OutFile $previous
    if ((Get-FileHash $previous).Hash -ne $fixture.sha256) { throw "Unexpected $fromVersion installer digest" }
    $app = "$root\Previous Version $fromVersion\Diehao"
    $binary = "$app\multi-agent-account-manager.exe"
    Invoke-Setup $previous "/S /D=$app" 0
    if ((Get-ItemProperty $registration).DisplayVersion -ne $fromVersion) { throw "Expected installed $fromVersion" }
    $original = (Get-FileHash $binary).Hash
    Test-Upgrade "fork-$fromVersion"
    Invoke-Setup "$app\uninstall.exe" "/S _?=$app" 0
    if ((Test-Path $binary) -or (Test-Path $registration)) { throw "Upgraded $fromVersion uninstall failed" }
  }
  Invoke-Setup $installer "/S /D=$root\clean" 0
  Invoke-Setup "$root\clean\uninstall.exe" "/S _?=$root\clean" 0
  if ((Get-Content "$foreign\multi-agent-account-manager.exe") -ne 'unrelated') { throw 'Changed unrelated file' }
  foreach ($dir in $data) {
    if ((Get-Content "$dir\sentinel") -ne 'original') { throw 'Changed user data' }
  }
} finally {
  foreach ($item in $cleanup) {
    if (Test-Path -LiteralPath $item) { Remove-Item -LiteralPath $item -Recurse -Force }
  }
}
