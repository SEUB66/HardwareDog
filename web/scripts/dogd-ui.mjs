/**
 * HARDWARE DOG / THE INTERFACE DOGD SERVES
 *
 *   node scripts/dogd-ui.mjs [dist] [out]        (defaults: dist, dist-dogd)
 *
 * Copies, from a build, the interface and every file it can ask for:
 * diagnostic.html, then each file of the build whose name appears in a file
 * already taken, until nothing new appears. Built names are hashed, so a
 * name that appears is a file the interface may load: a little more than
 * needed at worst, never a file missing. The landing pages, the pictures
 * only they show, the sharing previews and the service worker stay out:
 * dogd serves the tool, on the network, to a phone (dogd --listen-lan,
 * docs/DOGD.md).
 *
 * dogd reads the result when it is built: DOGD_UI=web/dist-dogd cargo build.
 */
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const dist = process.argv[2] ?? 'dist';
const out = process.argv[3] ?? 'dist-dogd';
const ENTRY = 'diagnostic.html';
/** Files whose text can name other files. */
const TEXT = /\.(html|js|mjs|css|webmanifest|json)$/;
/** Never served by dogd: the worker caches for hardwaredog.org; dogd serves its own copy. */
const NEVER = /^(sw\.js|install|404\.html|index\.html|engineering\.html|sitemap\.xml|robots\.txt|BingSiteAuth\.xml)$|^og\//;

/** @param {string} dir @returns {string[]} */
const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [relative(dist, p).split('\\').join('/')];
  });

export function closure(root = dist) {
  const all = walk(root).filter((f) => !NEVER.test(f));
  if (!all.includes(ENTRY)) throw new Error(`${root}/${ENTRY} missing: npm run build first`);
  const taken = new Set([ENTRY]);
  const queue = [ENTRY];
  while (queue.length) {
    const f = queue.shift();
    if (!TEXT.test(f)) continue;
    const text = readFileSync(join(root, f), 'utf8');
    for (const c of all) {
      if (taken.has(c)) continue;
      // by its name: a chunk names its neighbours ./x-hash.js, a picture x-hash.webp
      if (text.includes(c.slice(c.lastIndexOf('/') + 1))) {
        taken.add(c);
        queue.push(c);
      }
    }
  }
  return [...taken].sort();
}

// Run as a script. Compared as URLs: on Windows the
// path is D:\..., the URL file:///D:/...
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = closure();
  rmSync(out, { recursive: true, force: true });
  let bytes = 0;
  for (const f of files) {
    mkdirSync(join(out, f, '..'), { recursive: true });
    cpSync(join(dist, f), join(out, f));
    bytes += statSync(join(dist, f)).size;
  }
  console.log(`${out}: ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB`);
}
