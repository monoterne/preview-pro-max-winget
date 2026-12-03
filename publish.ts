import { mkdir } from "node:fs/promises";

const upstream = "monoterne/PreviewProMax";
const tag = process.argv[2];
if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error("Usage: bun run publish.ts vMAJOR.MINOR.PATCH");

const version = tag.slice(1);
const result = Bun.spawnSync(["gh", "api", `repos/${upstream}/releases/tags/${tag}`], { stderr: "inherit" });
if (result.exitCode !== 0) throw new Error(`Could not read release ${tag}`);

type Asset = { name: string; browser_download_url: string; digest: string };
const release: { draft: boolean; prerelease: boolean; assets: Asset[] } = JSON.parse(result.stdout.toString());
if (release.draft || release.prerelease) throw new Error("Publish a stable GitHub release first");

const installers = await Promise.all(["x64", "arm64"].map(async Architecture => {
  const name = `Preview_Pro_Max_${version}_${Architecture}-setup.exe`;
  const asset = release.assets.find(asset => asset.name === name);
  if (!asset || !/^sha256:[0-9a-f]{64}$/.test(asset.digest)) throw new Error(`Missing release installer or digest for ${name}`);
  const InstallerUrl = `https://github.com/${upstream}/releases/download/${tag}/${name}`;
  if (asset.browser_download_url !== InstallerUrl) throw new Error(`Unexpected release URL for ${name}`);

  const response = await fetch(InstallerUrl);
  if (!response.ok) throw new Error(`Could not download ${name}: ${response.status}`);
  const InstallerSha256 = Bun.CryptoHasher.hash("sha256", await response.arrayBuffer(), "hex");
  if (asset.digest !== `sha256:${InstallerSha256}`) throw new Error(`Checksum mismatch for ${name}`);
  return { Architecture, InstallerUrl, InstallerSha256 };
}));

const packageId = "Monoterne.PreviewProMax";
const identity = `PackageIdentifier: ${packageId}
PackageVersion: ${version}
`;
const documents = [
  ["version", "", "DefaultLocale: en-US"],
  ["defaultLocale", ".locale.en-US", `PackageLocale: en-US
Publisher: monoterne
PackageName: Preview Pro Max
PackageUrl: https://github.com/${upstream}
License: BSD-3-Clause
LicenseUrl: https://github.com/${upstream}/blob/main/LICENSE
ShortDescription: A desktop PDF viewer built with Tauri and Mozilla PDF.js.
Moniker: preview-pro-max`],
  ["installer", ".installer", `InstallerType: nullsoft
Scope: user
ProductCode: Preview Pro Max
InstallerSwitches:
  Silent: /S
  SilentWithProgress: /P
Installers:
${installers.map(({ Architecture, InstallerUrl, InstallerSha256 }) => `- Architecture: ${Architecture}
  InstallerUrl: ${InstallerUrl}
  InstallerSha256: ${InstallerSha256}`).join("\n")}`],
];

const directory = new URL(`./manifests/${version}/`, import.meta.url);
await mkdir(directory, { recursive: true });
for (const [type, suffix, fields] of documents) {
  const manifest = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.${type.toLowerCase()}.1.6.0.schema.json
${identity}${fields}
ManifestType: ${type}
ManifestVersion: 1.6.0
`;
  const file = Bun.file(new URL(`${packageId}${suffix}.yaml`, directory));
  if (await file.exists()) {
    if (await file.text() !== manifest) throw new Error(`The existing manifest for ${version} differs from the release`);
  } else {
    await Bun.write(file, manifest);
  }
}
console.log(`Verified ${version} x64 and ARM64 NSIS installers`);
