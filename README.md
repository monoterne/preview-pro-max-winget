# Preview Pro Max WinGet source

Open PowerShell as Administrator. Download the source's self-signed certificate, verify its SHA-256 fingerprint, and trust it as a publisher on this machine. WinGet requires the certificate to verify the source index.

```powershell
$cert = Join-Path $env:TEMP 'preview-pro-max-winget.cer'
Invoke-WebRequest 'https://monoterne.github.io/preview-pro-max-winget/preview-pro-max-winget.cer' -OutFile $cert
if ((Get-FileHash $cert).Hash -ne '3CEFBD5FCA19C9D7A547C37E9E05A067CD52CE4728B3AA43EEB8A0E38DC23217') {
    throw 'Unexpected Preview Pro Max source certificate'
}
Import-Certificate -FilePath $cert -CertStoreLocation Cert:/LocalMachine/TrustedPeople
```

Add the source once. WinGet selects the x64 or ARM64 NSIS installer for your PC.

```powershell
winget source add --name preview-pro-max --arg https://monoterne.github.io/preview-pro-max-winget --type Microsoft.PreIndexed.Package
winget install --id Monoterne.PreviewProMax --exact --source preview-pro-max
```

Update with `winget upgrade --id Monoterne.PreviewProMax --exact --source preview-pro-max`.

## Publish an update

After publishing the stable native GitHub release, run the following with Node.js 24 or later. The release must include the matching `PreviewProMax-source.tar.gz` archive and both Windows NSIS installers from `cargo xtask dist`.

```sh
node publish.mjs vVERSION
```

The script uses the public GitHub API and verifies both installer downloads against their SHA-256 digests before writing the versioned manifests. Use a new version for the native release so existing clients can upgrade from 0.4.4. Commit and push the manifests to `main`. GitHub Actions signs the index, verifies installer selection on Windows x64 and ARM64, and deploys the source to GitHub Pages. Verify the public source with `winget source update --name preview-pro-max` and `winget show --id Monoterne.PreviewProMax --exact --source preview-pro-max --versions`.

The publishing workflow uses the repository secrets `WINGET_SOURCE_PFX` and `WINGET_SOURCE_PASSWORD`. Keep the signing certificate and the index package identity consistent across releases so existing clients can verify updates. Pin the public certificate to the published SHA-256 above. The encrypted signing backup is stored on the publisher's Mac in `~/Library/Application Support/Preview Pro Max/WinGet/signing.pfx`. Its password is in the login Keychain under `Preview Pro Max WinGet signing password`, account `monoterne`.
