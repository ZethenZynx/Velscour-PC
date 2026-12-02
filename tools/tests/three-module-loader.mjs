import path from 'node:path';
import { pathToFileURL } from 'node:url';

const artifactRoot = process.env.VELSCOUR_TEST_ARTIFACT;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'three' || specifier.startsWith('three/addons/')) {
    if (!artifactRoot) throw new Error('VELSCOUR_TEST_ARTIFACT must point at a prepared Pages artifact');
    const [bareSpecifier, query = ''] = specifier.split('?', 2);
    const suffix = bareSpecifier === 'three' ? 'vendor/three/three.module.min.js' : `vendor/${bareSpecifier}`;
    const url = pathToFileURL(path.resolve(artifactRoot, suffix));
    url.search = query ? `?${query}` : '';
    return { url: url.href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
