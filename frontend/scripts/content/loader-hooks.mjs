/**
 * Node module hooks so plain Node can import the site's content files (src/content/*.ts):
 * extensionless relative imports resolve to .ts, and Vite asset imports (`…webp?url`) become
 * `asset:<path under src/assets>` strings — how the admin refers to images bundled with the site.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ASSETS = '/src/assets/';

export async function resolve(specifier, context, next) {
  if (specifier.endsWith('?url') && context.parentURL) {
    const url = new URL(specifier.slice(0, -4), context.parentURL);
    return { url: `${url.href}?asset`, shortCircuit: true, format: 'module' };
  }
  if (/^\.\.?\//.test(specifier) && !/\.[cm]?[jt]s$|\.json$/.test(specifier) && context.parentURL) {
    const url = new URL(`${specifier}.ts`, context.parentURL);
    if (existsSync(fileURLToPath(url))) return { url: url.href, shortCircuit: true };
  }
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (url.endsWith('?asset')) {
    const path = fileURLToPath(url.slice(0, -6)).replace(/\\/g, '/');
    const i = path.indexOf(ASSETS);
    const ref = i >= 0 ? `asset:${path.slice(i + ASSETS.length)}` : pathToFileURL(path).href;
    return {
      format: 'module',
      source: `export default ${JSON.stringify(ref)};`,
      shortCircuit: true,
    };
  }
  return next(url, context);
}
