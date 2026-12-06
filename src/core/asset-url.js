import { GAME_BUILD_ID } from '../data/build-version.js';

/** Resolve runtime asset paths from the site root in both the page and module workers. */
export function assetUrl(path) {
  const base = globalThis.__VELSCOUR_ASSET_BASE__
    || (typeof document !== 'undefined' ? document.baseURI : import.meta.url);
  const url = new URL(path, base);
  // Metadata fetched at runtime is not covered by the build script's static
  // import rewriting. Stamp it too so workers cannot reuse stale layout data.
  if (GAME_BUILD_ID.startsWith('pages-') && !url.searchParams.has('v')) {
    url.searchParams.set('v', GAME_BUILD_ID);
  }
  return url.href;
}
