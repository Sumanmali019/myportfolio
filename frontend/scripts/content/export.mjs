#!/usr/bin/env node
/**
 * Exports the site's current content (src/content) as a bundle the admin backend imports on
 * first start (../backend/seed/content.json), so the admin begins from what is live.
 *
 *   pnpm content:export
 *
 * Images bundled with the site are referenced as `asset:apps/<file>`; the site resolves those
 * to its own copies (src/content/remote.ts).
 */
import { register } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

register('./loader-hooks.mjs', import.meta.url);

const { profile } = await import('../../src/content/profile.ts');
const { allShowcase } = await import('../../src/content/showcase.ts');

const OUT = resolve('../backend/seed/content.json');

/** Animations the scenes play (src/assets/lottie/<id>.json). */
const ANIMATIONS = [
  [
    'graduation-cap-toss',
    'Graduation cap toss',
    '02-graduation',
    'Suman throws his cap; the camera follows it.',
  ],
  [
    'typing-top-view',
    'Typing (his hands)',
    '03-kolkata',
    'His hands on the keyboard, seen from his eyes.',
  ],
  [
    'interview-offer-mail',
    'Interview → offer (BeWorld)',
    '04-interview',
    'Video interview, then the offer mail and PDF.',
  ],
  ['india-flight-ccu-hyd', 'Flight Kolkata → Hyderabad', '04-flight-hyd', 'The in-flight map.'],
  [
    'day-night-hyd',
    'Hyderabad day and night',
    '05-hyderabad',
    'The Hyderabad room through the day.',
  ],
  [
    'india-flight-hyd-ccu',
    'Flight Hyderabad → Kolkata',
    '07-flight-home',
    'The in-flight map home.',
  ],
  [
    'flutter-oss-contributor',
    'Flutter open-source PR',
    '10-open-source',
    'Writing and merging the Flutter PR.',
  ],
  [
    'interview-offer-mail-neura',
    'Interview → offer (Neura)',
    '08-interview',
    'Video interview, then the offer from Neura Dynamics.',
  ],
  [
    'mouse-top-view',
    'Mouse click close-up',
    '',
    'His hand on the mouse, shown on every on-screen click.',
  ],
];

const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const host = (u) => {
  try {
    return new URL(u).host.replace(/^www\./, '');
  } catch {
    return '';
  }
};

function linksOf(url) {
  if (!url) return {};
  const h = host(url);
  if (h === 'play.google.com') return { playStore: url };
  if (h === 'apps.apple.com') return { appStore: url };
  return { web: url };
}

function showcaseOf(key) {
  const s = allShowcase.find((x) => x.key === key);
  if (!s) return undefined;
  return {
    logo: s.logo,
    about: s.about,
    stack: s.stack,
    shots: s.shots.map((url, i) => ({ url, caption: s.captions[i] ?? '' })),
    accent: s.accent,
    ...(s.shotSeconds ? { shotSeconds: s.shotSeconds } : {}),
    ...(s.liveSeconds ? { liveSeconds: s.liveSeconds } : {}),
    ...(s.personal ? { personal: true } : {}),
    ...(s.store ? { store: s.store } : {}),
    ...(s.site ? { site: { url: s.site.url, title: s.site.title } } : {}),
  };
}

const { experience, projects, apps, ...rest } = profile;
const bundle = {
  version: 'seed',
  profile: { ...rest },
  companies: experience.map((e) => ({ id: slug(e.company), ...e })),
  projects: projects.map(({ key, ...p }) => {
    const logo = allShowcase.find((s) => s.key === key)?.logo;
    return { id: key, ...p, ...(logo ? { logo } : {}) };
  }),
  apps: apps.map(({ key, url, ...a }) => ({
    id: key,
    ...a,
    links: linksOf(url),
    ...(showcaseOf(key) ? { showcase: showcaseOf(key) } : {}),
  })),
  animations: ANIMATIONS.map(([id, name, scene, description]) => ({
    id,
    name,
    ...(scene ? { scene } : {}),
    description,
    wired: true,
  })),
};

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(bundle, null, 2)}\n`);
console.log(
  `exported ${bundle.companies.length} companies, ${bundle.projects.length} projects, ${bundle.apps.length} apps, ${bundle.animations.length} animations → ${OUT}`,
);
