$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true

$catalog = (Resolve-Path 'site').Path
Import-Certificate -FilePath "$catalog/preview-pro-max-winget.cer" -CertStoreLocation Cert:/LocalMachine/TrustedPeople | Out-Null

winget --version
winget source add --name preview-pro-max-test --arg $catalog --type Microsoft.PreIndexed.Package --disable-interactivity
$details = (winget show --id Monoterne.PreviewProMax --exact --source preview-pro-max-test --disable-interactivity) -join "`n"
Write-Output $details
$architecture = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
if ($details -notmatch "_$architecture-setup\.exe") {
  throw "WinGet did not select the native $architecture installer"
}
