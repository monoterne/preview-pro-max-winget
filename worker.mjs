const packageId = 'Monoterne.PreviewProMax';
const packageName = 'Preview Pro Max';
const publisher = 'monoterne';
const moniker = 'preview-pro-max';
const projectUrl = 'https://github.com/monoterne/PreviewProMax';
const catalogUrl = 'https://raw.githubusercontent.com/monoterne/preview-pro-max-winget/main/versions.json';
const productCode = packageName; // The Tauri NSIS installer uses the product name as its uninstall key.

const searchableFields = {
  PackageIdentifier: packageId,
  PackageName: packageName,
  Moniker: moniker,
  ProductCode: productCode,
};

function matches(value, { KeyWord, MatchType } = {}) {
  if (typeof value !== 'string' || typeof KeyWord !== 'string') return false;
  if (MatchType === 'Exact') return value === KeyWord;
  value = value.toLowerCase();
  const keyword = KeyWord.toLowerCase();
  if (MatchType === 'StartsWith') return value.startsWith(keyword);
  if (MatchType === 'Substring') return value.includes(keyword);
  return MatchType === 'CaseInsensitive' && value === keyword;
}

function matchesField({ PackageMatchField, RequestMatch }) {
  return matches(searchableFields[PackageMatchField], RequestMatch);
}

function matchesSearch({ FetchAllManifests, Query, Inclusions = [], Filters = [] }) {
  return (FetchAllManifests || (!Query && !Inclusions.length)
    || [packageId, packageName, moniker].some(value => matches(value, Query))
    || Inclusions.some(matchesField)) && Filters.every(matchesField);
}

async function readCatalog() {
  const response = await fetch(catalogUrl);
  if (!response.ok) throw new Error('Unable to read WinGet catalog');
  return response.json();
}

function noResults() {
  return new Response(null, { status: 204 });
}

const defaultLocale = {
  PackageLocale: 'en-US',
  Publisher: publisher,
  PackageName: packageName,
  PackageUrl: projectUrl,
  License: 'BSD-3-Clause',
  LicenseUrl: projectUrl + '/blob/main/LICENSE',
  ShortDescription: 'A desktop PDF viewer built with Tauri and Mozilla PDF.js.',
  Moniker: moniker,
};

export default {
  async fetch(request) {
    const { pathname, searchParams } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/information') {
      return Response.json({ Data: {
        SourceIdentifier: 'Monoterne.PreviewProMax.Source',
        ServerSupportedVersions: ['1.0.0'],
      } });
    }
    if (request.method === 'POST' && pathname === '/manifestSearch') {
      let matched;
      try {
        matched = matchesSearch(await request.json());
      } catch {
        return new Response(null, { status: 400 });
      }
      if (!matched) return noResults();
      const versions = await readCatalog();
      return Response.json({ Data: [{
        PackageIdentifier: packageId,
        PackageName: packageName,
        Publisher: publisher,
        Versions: versions.map(({ version }) => ({ PackageVersion: version, ProductCodes: [productCode] })),
      }] });
    }
    if (request.method === 'GET' && pathname.toLowerCase() === '/packagemanifests/' + packageId.toLowerCase()) {
      if (searchParams.get('Channel')) return noResults();
      const requestedVersion = searchParams.get('Version');
      const versions = (await readCatalog()).filter(({ version }) => !requestedVersion || version === requestedVersion);
      if (!versions.length) return noResults();
      return Response.json({ Data: {
        PackageIdentifier: packageId,
        Versions: versions.map(({ version, installers }) => ({
          PackageVersion: version,
          DefaultLocale: defaultLocale,
          Installers: installers.map(installer => ({
            ...installer,
            InstallerType: 'nullsoft',
            Scope: 'user',
            ProductCode: productCode,
            InstallerSwitches: { Silent: '/S', SilentWithProgress: '/P' },
          })),
        })),
      } });
    }
    if (request.method === 'GET' && pathname === '/') {
      return Response.redirect('https://github.com/monoterne/preview-pro-max-winget');
    }
    return new Response(null, { status: 404 });
  },
};
