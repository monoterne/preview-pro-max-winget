$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true

$catalog = (Resolve-Path 'site').Path
Import-Certificate -FilePath "$catalog/preview-pro-max-winget.cer" -CertStoreLocation Cert:/LocalMachine/TrustedPeople | Out-Null

$architecture = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
$winget = (Get-Command winget.exe -ErrorAction SilentlyContinue).Source
if (!$winget) {
  $appInstaller = Get-AppxPackage -Name Microsoft.DesktopAppInstaller
  if (!$appInstaller) {
    $base = 'https://github.com/microsoft/winget-cli/releases/download/v1.29.380'
    $bundle = Join-Path $env:RUNNER_TEMP 'Microsoft.DesktopAppInstaller_8wekyb3d8bbwe.msixbundle'
    $dependencies = Join-Path $env:RUNNER_TEMP 'winget-dependencies.zip'
    $expanded = Join-Path $env:RUNNER_TEMP 'winget-dependencies'
    curl.exe --fail --location --retry 3 --silent --show-error "$base/Microsoft.DesktopAppInstaller_8wekyb3d8bbwe.msixbundle" -o $bundle
    curl.exe --fail --location --retry 3 --silent --show-error "$base/DesktopAppInstaller_Dependencies.zip" -o $dependencies
    Expand-Archive $dependencies $expanded
    $packages = @(Get-ChildItem "$expanded/$architecture/*.appx" | Select-Object -ExpandProperty FullName)
    Add-AppxPackage -Path $bundle -DependencyPath $packages
    $appInstaller = Get-AppxPackage -Name Microsoft.DesktopAppInstaller
  }
  $winget = Join-Path $appInstaller.InstallLocation 'winget.exe'
}

& $winget --version
& $winget source add --name preview-pro-max-test --arg $catalog --type Microsoft.PreIndexed.Package --disable-interactivity
$details = (& $winget show --id Monoterne.PreviewProMax --exact --source preview-pro-max-test --disable-interactivity) -join "`n"
Write-Output $details
if ($details -notmatch "_$architecture-setup\.exe") {
  throw "WinGet did not select the native $architecture installer"
}
