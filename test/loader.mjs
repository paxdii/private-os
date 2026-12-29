// Lässt Node die TypeScript-Dateien der App direkt laden: löst "@/..." und
// Importe ohne Dateiendung auf.
//   node --import ./test/loader.mjs --experimental-transform-types ...
import { existsSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, resolve as join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const isFile = (path) => existsSync(path) && statSync(path).isFile();

registerHooks({
  resolve(specifier, context, next) {
    let path = null;
    if (specifier.startsWith('@/')) path = join(root, specifier.slice(2));
    else if (/^\.\.?\//.test(specifier) && context.parentURL?.startsWith('file:') && !context.parentURL.includes('/node_modules/')) {
      path = join(dirname(fileURLToPath(context.parentURL)), specifier);
    }
    if (path && !isFile(path)) {
      const hit = ['.ts', '.tsx', '/index.ts'].map((ext) => path + ext).find(isFile);
      if (hit) return next(pathToFileURL(hit).href, context);
    } else if (path) return next(pathToFileURL(path).href, context);
    return next(specifier, context);
  },
});
