$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true

$root = (Resolve-Path "$PSScriptRoot/..").Path
$stage = Join-Path $env:RUNNER_TEMP 'winget-index'
$site = Join-Path $root 'site'
$publicData = Join-Path $stage 'Public'
New-Item -ItemType Directory -Path $publicData, $site | Out-Null
Copy-Item "$PSScriptRoot/*.png" $stage
Copy-Item "$root/manifests" $site -Recurse
Copy-Item "$root/preview-pro-max-winget.cer" $site

# A rerun publishes the same source version. A later workflow run advances it.
$build = [int]$env:GITHUB_RUN_NUMBER
$sourceVersion = "1.$([Math]::Floor($build / 65536)).$($build % 65536).0"
(Get-Content "$PSScriptRoot/AppxManifest.xml" -Raw).Replace('__VERSION__', $sourceVersion) |
  Set-Content "$stage/AppxManifest.xml" -Encoding utf8NoBOM

$utils = Join-Path $env:RUNNER_TEMP 'winget-utils.zip'
Invoke-WebRequest 'https://api.nuget.org/v3-flatcontainer/microsoft.windowspackagemanager.utils/1.29.380/microsoft.windowspackagemanager.utils.1.29.380.nupkg' -OutFile $utils
if ((Get-FileHash $utils).Hash -ne 'A6C67BD8FE35AFCECFFA123B2080B3172E10A5BC15B01413E963D32DDF10C649') {
  throw 'Unexpected WinGet utility package hash'
}
$utilsDir = Join-Path $env:RUNNER_TEMP 'winget-utils'
Expand-Archive $utils $utilsDir
$dll = Join-Path $utilsDir 'runtimes/win-x64/native/WinGetUtil.dll'
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class WinGetIndex {
  [DllImport(@"$dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
  public static extern int WinGetSQLiteIndexCreate(string path, uint major, uint minor, out IntPtr index);
  [DllImport(@"$dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
  public static extern int WinGetSQLiteIndexAddManifest(IntPtr index, string path, string relativePath);
  [DllImport(@"$dll", ExactSpelling = true)]
  public static extern int WinGetSQLiteIndexPrepareForPackaging(IntPtr index);
  [DllImport(@"$dll", ExactSpelling = true)]
  public static extern int WinGetSQLiteIndexClose(IntPtr index);
}
"@

$marshal = [Runtime.InteropServices.Marshal]
$index = [IntPtr]::Zero
# WinGet reads the V1 index from source.msix, including clients that try source2.msix first.
$marshal::ThrowExceptionForHR([WinGetIndex]::WinGetSQLiteIndexCreate("$publicData/index.db", 1, 7, [ref]$index))
try {
  $manifests = @(Get-ChildItem "$site/manifests" -Recurse -Filter '*.yaml' -File)
  if (!$manifests.Count) { throw 'No package manifests found' }
  foreach ($manifest in $manifests) {
    $relative = [IO.Path]::GetRelativePath($site, $manifest.FullName).Replace('\', '/')
    $marshal::ThrowExceptionForHR([WinGetIndex]::WinGetSQLiteIndexAddManifest($index, $manifest.FullName, $relative))
  }
  $marshal::ThrowExceptionForHR([WinGetIndex]::WinGetSQLiteIndexPrepareForPackaging($index))
} finally {
  $marshal::ThrowExceptionForHR([WinGetIndex]::WinGetSQLiteIndexClose($index))
}

$sdk = Get-ChildItem "${env:ProgramFiles(x86)}/Windows Kits/10/bin/*/x64/makeappx.exe" |
  Sort-Object { [version]$_.Directory.Parent.Name } -Descending | Select-Object -First 1
if (!$sdk) { throw 'Windows SDK MakeAppx not found' }
$package = "$site/source.msix"
& $sdk.FullName pack /d $stage /p $package /h SHA256

$pfx = Join-Path $env:RUNNER_TEMP 'winget-source.pfx'
try {
  [IO.File]::WriteAllBytes($pfx, [Convert]::FromBase64String($env:WINGET_SOURCE_PFX))
  $password = ConvertTo-SecureString $env:WINGET_SOURCE_PASSWORD -AsPlainText -Force
  $cert = Import-PfxCertificate -FilePath $pfx -Password $password -CertStoreLocation Cert:/CurrentUser/My
  $publicCert = [Security.Cryptography.X509Certificates.X509Certificate2]::new("$root/preview-pro-max-winget.cer")
  if ($cert.Thumbprint -ne $publicCert.Thumbprint) { throw 'Signing key differs from the published certificate' }
  & "$($sdk.DirectoryName)/signtool.exe" sign /fd SHA256 /sha1 $cert.Thumbprint $package
} finally {
  Remove-Item $pfx -Force -ErrorAction SilentlyContinue
}
