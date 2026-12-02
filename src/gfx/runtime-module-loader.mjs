function messageOf(error) { return String(error?.message || error || 'Unknown module import failure').slice(0, 500); }

async function inspectResponse(url, fetchImpl) {
  if (typeof fetchImpl !== 'function') return null;
  try {
    const response = await fetchImpl(url, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache, no-store' } });
    const info = { status: Number(response.status) || null, contentType: response.headers?.get?.('content-type') || null };
    try { await response.body?.cancel?.(); } catch { /* response metadata is enough */ }
    return info;
  } catch (error) {
    return { status: null, contentType: null, fetchError: messageOf(error) };
  }
}

/** Import one runtime module, making at most one cache-busted retry for recoverable fetch failures. */
export async function importRuntimeModule({ moduleId, url, baseUrl, buildId, context = {},
  importModule = (specifier) => import(specifier), fetchImpl = globalThis.fetch, recordEvent = null }) {
  let resolvedUrl;
  try {
    if (typeof url !== 'string' || !url.trim() || /^(?:undefined|null)$/i.test(url.trim())) {
      throw new TypeError('Runtime module URL is missing or empty');
    }
    resolvedUrl = new URL(url, baseUrl).href;
    const pathname = new URL(resolvedUrl).pathname;
    if (/\/(?:undefined|null)$/i.test(pathname)) throw new TypeError(`Runtime module URL resolves to an invalid filename: ${pathname}`);
  } catch (error) {
    const details = { ...context, stage: 'runtime-module-registry', moduleId: String(moduleId),
      suppliedUrl: typeof url === 'string' ? url : String(url), resolvedUrl: resolvedUrl || null, attempts: 0, buildId,
      resolutionFailure: messageOf(error) };
    recordEvent?.('runtime-module-resolution-failed', details, 'error');
    const failure = new TypeError(`Runtime module ${String(moduleId)} has no valid registered path. ${messageOf(error)}`, { cause: error });
    failure.dungeonEntryContext = details;
    throw failure;
  }
  recordEvent?.('runtime-module-resolved', { ...context, moduleId, suppliedUrl: url, resolvedUrl, buildId }, 'runtime');
  try { return await importModule(resolvedUrl); }
  catch (firstError) {
    const response = await inspectResponse(resolvedUrl, fetchImpl);
    const status = response?.status ?? null;
    const mayRetry = status == null || status === 200 || status === 408 || status === 429 || status >= 500;
    let retryUrl = null, retryError = null;
    if (mayRetry) {
      const retry = new URL(resolvedUrl);
      retry.searchParams.set('_runtime_retry', '1');
      retryUrl = retry.href;
      try {
        const loaded = await importModule(retryUrl);
        recordEvent?.('runtime-module-import-recovered', {
          ...context, moduleId, failedUrl: resolvedUrl, retryUrl, attempts: 2,
          httpStatus: status, contentType: response?.contentType || null,
          firstFailure: messageOf(firstError), buildId,
        }, 'runtime');
        return loaded;
      } catch (error) { retryError = error; }
    }

    const details = {
      ...context, stage: 'runtime-module-import', moduleId, failedUrl: resolvedUrl, retryUrl,
      attempts: retryUrl ? 2 : 1, httpStatus: status, contentType: response?.contentType || null,
      fetchError: response?.fetchError || null, firstFailure: messageOf(firstError),
      retryFailure: retryError ? messageOf(retryError) : null, buildId,
    };
    recordEvent?.('runtime-module-import-failed', details, 'error');
    const cause = retryError || firstError;
    const error = new Error(`Could not load runtime module ${moduleId} from ${resolvedUrl}${status ? ` (HTTP ${status})` : ''}. ${messageOf(cause)}`, { cause });
    error.dungeonEntryContext = details;
    throw error;
  }
}
