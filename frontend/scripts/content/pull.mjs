#!/usr/bin/env node
/**
 * Pulls the content published from the admin (backend/) before the site builds:
 *
 *   CONTENT_API_URL=https://admin.example.com pnpm build     (runs as `prebuild`)
 *
 * 1. GET {CONTENT_API_URL}/api/v1/content: the bundle (profile, companies, projects, apps,
 *    animations).
 * 2. Uploaded files (logos, screenshots, résumé) are downloaded into public/remote/ and the
 *    bundle points at those copies: the site serves everything itself (its CSP allows only
 *    'self' images).
 * 3. Replaced animations are written over src/assets/lottie/<slot>.json and the scene art is
 *    regenerated (`pnpm art`), so scenes play the new Lottie.
 * 4. The bundle is written to src/content/remote.json (build-time only: profile, links,
 *    shelves; merged by src/content/remote.ts) and each chapter's monitor entries to
 *    src/content/remote-apps.json (the client's share; merged by src/content/showcase.ts).
 *
 * 5. A CV published from the admin: GET {CONTENT_API_URL}/api/v1/resume.pdf is written over
 *    public/resume.pdf, and its text replaces src/content/resume.ts (via remote.ts).
 *
 * Without CONTENT_API_URL it does nothing: the site builds from its content files.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const API = process.env.CONTENT_API_URL?.replace(/\/$/, '');
const REMOTE_JSON = resolve('src/content/remote.json');
const REMOTE_APPS = resolve('src/content/remote-apps.json');
const PUBLIC_DIR = resolve('public/remote');
const LOTTIE_DIR = resolve('src/assets/lottie');

if (!API) {
  for (const f of [REMOTE_JSON, REMOTE_APPS]) if (!existsSync(f)) writeFileSync(f, '{}\n');
  console.log('content: no CONTENT_API_URL, building from src/content');
  process.exit(0);
}

async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`GET ${url}: HTTP ${res.status}`);
  return res;
}

const EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
};

/**
 * An image bundled with the site (`asset:apps/x.webp`, how the admin refers to the images that
 * were there before it): copied to public/remote/ so every image in the bundle is a site path.
 */
function bundledCopy(ref) {
  const rel = ref.slice('asset:'.length);
  if (!/^[\w-]+(\/[\w.-]+)+$/.test(rel)) throw new Error(`content: bad asset reference ${ref}`);
  const src = resolve('src/assets', rel);
  if (!existsSync(src)) throw new Error(`content: ${ref} is not in src/assets`);
  const name = rel.replace(/\//g, '-');
  mkdirSync(PUBLIC_DIR, { recursive: true });
  copyFileSync(src, resolve(PUBLIC_DIR, name));
  return `/remote/${name}`;
}

/** Download an uploaded file once (named by its URL's hash) and return its site path. */
const downloaded = new Map();
async function localCopy(url) {
  if (typeof url === 'string' && url.startsWith('asset:')) return bundledCopy(url);
  if (typeof url !== 'string' || !/^https?:\/\//.test(url)) return url;
  if (downloaded.has(url)) return downloaded.get(url);
  const res = await get(url);
  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim();
  const ext = EXT[type] ?? new URL(url).pathname.match(/\.[a-z0-9]{2,4}$/i)?.[0] ?? '';
  if (!ext) throw new Error(`${url}: unexpected content type ${type}`);
  const name = `${createHash('sha256').update(url).digest('hex').slice(0, 16)}${ext}`;
  mkdirSync(PUBLIC_DIR, { recursive: true });
  writeFileSync(resolve(PUBLIC_DIR, name), Buffer.from(await res.arrayBuffer()));
  const path = `/remote/${name}`;
  downloaded.set(url, path);
  return path;
}

const bundle = await (await get(`${API}/api/v1/content`)).json();
if (!bundle?.profile) throw new Error('content: the bundle has no profile');

if (bundle.resume) {
  // The CV published from the admin: its PDF replaces public/resume.pdf, which the site's
  // "Download CV" serves; its text replaces src/content/resume.ts (remote.ts).
  const pdf = Buffer.from(await (await get(`${API}/api/v1/resume.pdf`)).arrayBuffer());
  if (pdf.subarray(0, 4).toString() !== '%PDF')
    throw new Error('content: /api/v1/resume.pdf is not a PDF');
  writeFileSync(resolve('public/resume.pdf'), pdf);
  bundle.profile.contact.resume = '/resume.pdf';
  console.log(`content: published CV (${Math.round(pdf.length / 1024)} KB PDF)`);
} else {
  bundle.profile.contact.resume = await localCopy(bundle.profile.contact.resume);
}
for (const p of bundle.projects) if (p.logo) p.logo = await localCopy(p.logo);
for (const a of bundle.apps) {
  const s = a.showcase;
  if (!s) continue;
  s.logo = await localCopy(s.logo);
  for (const shot of s.shots ?? []) shot.url = await localCopy(shot.url);
}

// Animations: replaced Lottie files over the bundled ones, then the scene art.
let changed = 0;
for (const anim of bundle.animations ?? []) {
  if (!anim.file || !anim.wired || !/^[a-z0-9-]+$/.test(anim.id)) continue;
  const text = await (await get(anim.file)).text();
  JSON.parse(text);
  const target = resolve(LOTTIE_DIR, `${anim.id}.json`);
  if (existsSync(target) && readFileSync(target, 'utf8') === text) continue;
  writeFileSync(target, text);
  changed++;
  console.log(`content: animation ${anim.id} replaced`);
}
if (changed) {
  console.log('content: regenerating scene art for the new animations');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', 'scripts/art/generate-scenes.mjs'],
    { stdio: 'inherit' },
  );
  execFileSync(process.execPath, ['scripts/optimize-svg.mjs'], { stdio: 'inherit' });
}

writeFileSync(REMOTE_JSON, `${JSON.stringify(bundle, null, 2)}\n`);

// The client's share: each chapter's monitor entries, already in the site's Showcase shape
// (src/content/showcase.ts), so the browser bundle carries data, not mapping code.
const byScene = {};
for (const a of bundle.apps) {
  const s = a.showcase;
  if (!s) continue;
  (byScene[a.scene] ??= []).push({
    key: a.id,
    name: a.name,
    logo: s.logo,
    about: s.about,
    stack: s.stack ?? [],
    shots: (s.shots ?? []).map((x) => x.url),
    captions: (s.shots ?? []).map((x) => x.caption),
    accent: s.accent,
    ...(s.shotSeconds ? { shotSeconds: s.shotSeconds } : {}),
    ...(s.liveSeconds ? { liveSeconds: s.liveSeconds } : {}),
    ...(s.personal ? { personal: true } : {}),
    ...(s.store ? { store: s.store } : {}),
    ...(s.site ? { site: s.site } : {}),
  });
}
writeFileSync(REMOTE_APPS, `${JSON.stringify(byScene)}\n`);
console.log(
  `content: ${bundle.apps.length} apps, ${bundle.projects.length} projects, ${bundle.companies.length} companies (version ${bundle.version}), ${downloaded.size} files`,
);
