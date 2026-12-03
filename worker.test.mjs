import { afterEach, expect, test } from 'bun:test';
import worker from './worker.mjs';
import versions from './versions.json';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const origin = 'https://catalog.example';
const packageId = 'Monoterne.PreviewProMax';
const version = versions[0].version;
const handle = (path, options) => worker.fetch(new Request(origin + path, options));
const search = body => handle('/manifestSearch', { method: 'POST', body: JSON.stringify(body) });
const byId = id => ({ PackageMatchField: 'PackageIdentifier', RequestMatch: { KeyWord: id, MatchType: 'CaseInsensitive' } });

test('WinGet can discover the REST contract and search by ID, name or uninstall key', async () => {
  globalThis.fetch = async () => Response.json(versions);
  const info = await (await handle('/information')).json();
  expect(info.Data.ServerSupportedVersions).toEqual(['1.0.0']);
  for (const body of [
    { FetchAllManifests: true },
    { Filters: [byId(packageId.toLowerCase())] },
    { Query: { KeyWord: 'preview', MatchType: 'Substring' } },
    { Inclusions: [{ PackageMatchField: 'ProductCode', RequestMatch: { KeyWord: 'Preview Pro Max', MatchType: 'Exact' } }] },
  ]) {
    const { Data } = await (await search(body)).json();
    expect(Data[0].PackageIdentifier).toBe(packageId);
    expect(Data[0].Versions[0].PackageVersion).toBe(version);
  }
  expect((await search({ Filters: [byId('Other.Package')] })).status).toBe(204);
});

test('a versioned manifest provides both NSIS installers and their hashes', async () => {
  globalThis.fetch = async () => Response.json(versions);
  const url = '/packageManifests/' + packageId;
  const { Data } = await (await handle(url + '?Version=' + version)).json();
  expect(Data.Versions).toHaveLength(1);
  const installers = Data.Versions[0].Installers;
  expect(installers.map(installer => installer.Architecture)).toEqual(['x64', 'arm64']);
  for (const installer of installers) {
    expect(installer.InstallerType).toBe('nullsoft');
    expect(installer.InstallerSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(installer.InstallerUrl).toEndWith(installer.Architecture + '-setup.exe');
  }
  expect((await handle(url + '?Version=0.0.0')).status).toBe(204);
});
