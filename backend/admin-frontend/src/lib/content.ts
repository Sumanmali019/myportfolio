// What the site knows about its chapters (src/content/scenes.ts). An app's chapter decides where
// its downloads join the odometer and which desk monitor shows its screens.

export interface Chapter {
  id: string;
  label: string;
  /** The chapter has a desk monitor that plays app screens (src/content/showcase.ts). */
  monitor?: boolean;
}

export const CHAPTERS: Chapter[] = [
  { id: '00-intro', label: 'Hello' },
  { id: '01-jadavpur', label: 'Jadavpur, 2017' },
  { id: '02-graduation', label: 'Graduation, 2021' },
  { id: '03-kolkata', label: 'Kolkata office — Cloudcraftz', monitor: true },
  { id: '04-interview', label: 'The BeWorld interview' },
  { id: '04-flight-hyd', label: 'Flight to Hyderabad' },
  { id: '05-hyderabad', label: 'Hyderabad — BeWorld & Scaler', monitor: true },
  { id: '07-flight-home', label: 'Flight home' },
  { id: '10-open-source', label: 'Open source' },
  { id: '08-interview', label: 'The Neura Dynamics interview' },
  { id: '09-leading', label: 'Leading the team' },
  { id: '09-cicd', label: 'Cloud & CI/CD', monitor: true },
  // All of Neura's products live here; the site splits them into chapters by year
  // (frontend/src/content/showcase.ts NEURA_CHAPTERS).
  { id: '09-neura-apps', label: 'Neura Dynamics — products', monitor: true },
  { id: '11-quiet-shelf', label: 'Personal work — The Quiet Shelf', monitor: true },
  { id: '11-khyaati', label: 'Personal work — Khyaati Prakashan', monitor: true },
  { id: '15-departures', label: 'Departures' },
];

export const chapterLabel = (id?: string) => CHAPTERS.find((c) => c.id === id)?.label ?? id ?? '—';

export const LINKS = [
  { key: 'playStore', label: 'Google Play' },
  { key: 'appStore', label: 'App Store' },
  { key: 'web', label: 'Website' },
] as const;

/** 520000 → "520K", 1200000 → "1.2M" (as the site's odometer does). */
export function formatCount(n: number): string {
  if (n >= 1e6) return `${+(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${Math.floor(n / 1e3)}K`;
  return String(Math.floor(n));
}

/* ------------------------------------------------------------------ paths */

export const getPath = (o: unknown, p: string): unknown =>
  p
    .split('.')
    .reduce<unknown>((a, k) => (a == null ? undefined : (a as Record<string, unknown>)[k]), o);

/** A copy of `o` with `p` set to `v` (copies only along the path). */
export function setPath<T>(o: T, p: string, v: unknown): T {
  const [k, ...rest] = p.split('.');
  const base = (o ?? {}) as Record<string, unknown>;
  const copy = (Array.isArray(base) ? [...base] : { ...base }) as Record<string, unknown>;
  copy[k!] = rest.length ? setPath(base[k!], rest.join('.'), v) : v;
  return copy as T;
}
