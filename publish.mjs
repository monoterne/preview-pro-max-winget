import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const upstream = "monoterne/PreviewProMax";
const tag = process.argv[2];
if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error("Usage: node publish.mjs vMAJOR.MINOR.PATCH");

const version = tag.slice(1);
const releaseResponse = await fetch(`https://api.github.com/repos/${upstream}/releases/tags/${tag}`, {
  headers: { Accept: "application/vnd.github+json", "User-Agent": "PreviewProMax-WinGet" },
});
if (!releaseResponse.ok) throw new Error(`Could not read release ${tag}: HTTP ${releaseResponse.status}`);
const release = await releaseResponse.json();
if (release.draft || release.prerelease) throw new Error("Publish a stable GitHub release first");
if (!release.assets.some(asset => asset.name === "PreviewProMax-source.tar.gz" && asset.state === "uploaded")) {
  throw new Error(`Release ${tag} is missing the native build's matching source archive (PreviewProMax-source.tar.gz)`);
}

const installers = await Promise.all(["x64", "arm64"].map(async Architecture => {
  const name = `Preview_Pro_Max_${version}_${Architecture}-setup.exe`;
  const asset = release.assets.find(asset => asset.name === name);
  if (asset?.state !== "uploaded" || !/^sha256:[0-9a-f]{64}$/.test(asset.digest)) {
    throw new Error(`Missing release installer or digest for ${name}`);
  }
  const InstallerUrl = `https://github.com/${upstream}/releases/download/${tag}/${name}`;
  if (asset.browser_download_url !== InstallerUrl) throw new Error(`Unexpected release URL for ${name}`);

  const response = await fetch(InstallerUrl);
  if (!response.ok || !response.body) throw new Error(`Could not download ${name}: HTTP ${response.status}`);
  const hash = createHash("sha256");
  for await (const chunk of response.body) hash.update(chunk);
  const InstallerSha256 = hash.digest("hex");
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
License: AGPL-3.0-or-later
LicenseUrl: https://github.com/${upstream}/blob/${tag}/LICENSE
ShortDescription: A native desktop PDF viewer built with Rust, GPUI and MuPDF.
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
const missing = [];
for (const [type, suffix, fields] of documents) {
  const manifest = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.${type.toLowerCase()}.1.6.0.schema.json
${identity}${fields}
ManifestType: ${type}
ManifestVersion: 1.6.0
`;
  const file = new URL(`${packageId}${suffix}.yaml`, directory);
  try {
    if (await readFile(file, "utf8") !== manifest) {
      throw new Error(`The existing manifest for ${version} differs from the release`);
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    missing.push([file, manifest]);
  }
}
await mkdir(directory, { recursive: true });
for (const [file, manifest] of missing) await writeFile(file, manifest, { flag: "wx" });
console.log(`Verified ${version} x64 and ARM64 NSIS installers`);
