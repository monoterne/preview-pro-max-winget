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

const catalog = Bun.file(new URL("./versions.json", import.meta.url));
const versions: { version: string; installers: typeof installers }[] = await catalog.json();
const existing = versions.find(entry => entry.version === version);
if (existing) {
  if (JSON.stringify(existing.installers) !== JSON.stringify(installers)) {
    throw new Error(`Installer checksums for published version ${version} changed`);
  }
} else {
  versions.push({ version, installers });
  versions.sort((left, right) => right.version.localeCompare(left.version, "en", { numeric: true }));
  await Bun.write(catalog, JSON.stringify(versions, null, 2) + "\n");
}
console.log(`Verified ${version} x64 and ARM64 NSIS installers`);
