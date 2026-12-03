#!/usr/bin/env node
/**
 * Fails the build if the client JavaScript is over 76 KB gzipped (total) or any scene SVG
 * is over 120 KB gzipped. Runs after `astro build` against dist/.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST = resolve('dist');
// 76 KB: room for the project descriptions, screen captions, the Scaler study screen, the
// hand-built cloud / CI/CD platform screens, the admin content loader (src/content/remote.ts),
// the Neura chapters split by year with the learning chapters between them; then 2 KB for the
// feedback form and the Google Analytics loader (gtag.js itself comes from Google, not counted).
const JS_BUDGET = 76 * 1024;
const SVG_BUDGET = 120 * 1024;

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

let files;
try {
  files = walk(DIST);
} catch {
  console.error('check-budgets: dist/ not found — run `astro build` first.');
  process.exit(1);
}

const gz = (f) => gzipSync(readFileSync(f), { level: 9 }).length;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const errors = [];

const js = files.filter((f) => f.endsWith('.js'));
const jsTotal = js.reduce((n, f) => n + gz(f), 0);
// Content published from the admin (scripts/content/pull.mjs) ships with the client as data:
// it raises the allowance by its own size, so the budget keeps policing code, and adding an
// app in the admin never fails the site's build.
const remoteApps = resolve('src/content/remote-apps.json');
const contentAllowance = existsSync(remoteApps) ? gz(remoteApps) : 0;
const jsBudget = JS_BUDGET + contentAllowance;
console.log(
  `JS (gzip, total of ${js.length} file(s)): ${kb(jsTotal)} / ${kb(jsBudget)}${contentAllowance > 64 ? ` (incl. ${kb(contentAllowance)} published content)` : ''}`,
);
if (jsTotal > jsBudget)
  errors.push(`JavaScript is ${kb(jsTotal)} gzipped — budget ${kb(jsBudget)}`);

const svgs = files.filter((f) => f.endsWith('.svg') && f.includes('_astro'));
let biggest = 0;
for (const f of svgs) {
  const size = gz(f);
  biggest = Math.max(biggest, size);
  if (size > SVG_BUDGET)
    errors.push(`${f.replace(DIST, 'dist')} is ${kb(size)} gzipped — budget ${kb(SVG_BUDGET)}`);
}
console.log(`Scene SVGs: ${svgs.length} file(s), largest ${kb(biggest)} gzip / ${kb(SVG_BUDGET)}`);

if (errors.length) {
  console.error(`\n✗ Budget exceeded:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log('✓ Budgets OK');
