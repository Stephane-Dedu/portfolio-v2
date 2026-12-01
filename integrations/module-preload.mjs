// Astro links each page's module script but not the chunks it imports, so the browser finds
// them one round trip at a time: the entry, then page.js, then gsap and lenis. After the
// build, list every chunk a page's scripts import statically as <link rel="modulepreload">
// in its <head>, so they all download alongside the HTML.
// Dynamic imports (the 3D engine) are left alone: Vite preloads their dependencies itself.

import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = /<script type="module" src="(\/_astro\/[^"]+\.js)"/g;
// Minified static imports: import{a}from"./x.js" and import"./x.js" (not import("./x.js"))
const STATIC_IMPORT = /(?:from|import)"\.\/([^"]+\.js)"/g;

async function* htmlFiles(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(path);
    else if (entry.name.endsWith('.html')) yield path;
  }
}

export default function modulePreload() {
  return {
    name: 'module-preload',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const imports = new Map();
        const importsOf = async (url) => {
          if (!imports.has(url)) {
            const code = await readFile(join(root, url), 'utf8');
            imports.set(url, [...code.matchAll(STATIC_IMPORT)].map(([, file]) => `/_astro/${file}`));
          }
          return imports.get(url);
        };
        let pages = 0;
        for await (const file of htmlFiles(root)) {
          const html = await readFile(file, 'utf8');
          const entries = [...html.matchAll(SCRIPT)].map(([, src]) => src);
          const found = new Set();
          const walk = async (url) => {
            for (const dep of await importsOf(url)) {
              if (found.has(dep) || entries.includes(dep)) continue;
              found.add(dep);
              await walk(dep);
            }
          };
          for (const entry of entries) await walk(entry);
          if (!found.size) continue;
          const links = [...found].map((href) => `<link rel="modulepreload" href="${href}">`).join('');
          await writeFile(file, html.replace('</head>', `${links}</head>`));
          pages++;
        }
        logger.info(`modulepreload links added to ${pages} pages`);
      },
    },
  };
}
