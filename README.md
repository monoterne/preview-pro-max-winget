# Preview Pro Max WinGet source

From an elevated Windows terminal, add the source. WinGet selects the x64 or ARM64 NSIS installer for your PC.

```powershell
winget source add --name preview-pro-max --arg https://preview-pro-max-winget.mattechili16.chatgpt.site --type Microsoft.Rest
winget install --id Monoterne.PreviewProMax --exact --source preview-pro-max
```

Update with `winget upgrade --id Monoterne.PreviewProMax --exact --source preview-pro-max`.

## Publish an update

After publishing the stable GitHub release with both Windows NSIS installers, run the following with Bun and an authenticated GitHub CLI.

```sh
bun run publish.ts vVERSION
bun test
```

The script verifies the two release downloads against GitHub's SHA-256 digests and adds the version to `versions.json`. Commit and push that file to `main`. The public REST source reads this catalog from GitHub. Verify the new version with `winget show --id Monoterne.PreviewProMax --exact --source preview-pro-max --versions`.

The endpoint runs `worker.mjs` as a Cloudflare Worker on Sites. A catalog update needs only a Git push. If the HTTP API changes, deploy the updated module as `dist/server/index.js` in the existing Sites project. [WinGet REST contract](https://github.com/microsoft/winget-cli-restsource/blob/main/documentation/WinGet-1.0.0.yaml)
