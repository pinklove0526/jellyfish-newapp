// Where the app under test is, and how its URLs look. Specs take these from here.
// URLs are used relative to the base URL, which ends in "/".
const withSlash = (url) => (url.endsWith('/') ? url : url + '/');

export const BASE_URL = withSlash(process.env.BASE_URL || 'http://localhost:8080/');

// A second instance of the app, started with MFE_VERSIONOVERRIDES_WEATHER=v2.
export const OVERRIDE_BASE_URL = process.env.OVERRIDE_BASE_URL && withSlash(process.env.OVERRIDE_BASE_URL);
// A third one, started with MFE_VERSIONOVERRIDES_SERVER=v2.
export const SERVER_V2_BASE_URL = process.env.SERVER_V2_BASE_URL && withSlash(process.env.SERVER_V2_BASE_URL);

// Where the shell gets its manifest. REL is for requests, ATTR is the value the
// shell shows in the Runtime graph (the page's data-manifest-url as served).
export const MANIFEST_REL = 'api/manifest';
export const MANIFEST_ATTR = '/api/manifest';
export const MANIFEST_GLOB = `**/${MANIFEST_REL}`;

// A tile's moduleUrl exactly as the manifest carries it, and its URL path on the wire.
export const moduleUrl = (id, version = 'v1') => `/tiles/${id}/${version}/index.js`;
export const modulePathname = moduleUrl;
