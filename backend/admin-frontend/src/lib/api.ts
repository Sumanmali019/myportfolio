// REST client for the Go API (/api/v1/admin) and the content types it serves
// (backend/internal/domain/entities.go). Fields the site no longer reads stay in these types so
// they round-trip untouched when a record is saved.

export const API = '/api/v1/admin';

export class ApiError extends Error {
  status: number;
  fields: Record<string, string>;
  constructor(status: number, body: { error?: string; fields?: Record<string, string> } | null) {
    super(body?.error || `HTTP ${status}`);
    this.status = status;
    this.fields = body?.fields ?? {};
  }
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, headers: {} };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    (init.headers as Record<string, string>)['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(path.startsWith('/') ? path : `${API}/${path}`, init);
  if (res.status === 204) return null as T;
  const data = await res.json().catch(() => null);
  if (res.status === 401 && !path.startsWith('/api/v1/auth/'))
    window.dispatchEvent(new Event('signed-out'));
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

/** POST a CV (or nothing: the saved draft) and get its PDF. */
export async function resumePDF(cv?: Resume): Promise<Blob> {
  const res = await fetch(`${API}/resume/pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: cv ? JSON.stringify(cv) : undefined,
  });
  if (res.status === 401) window.dispatchEvent(new Event('signed-out'));
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  return res.blob();
}

/** Save a blob as a file. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const pdfName = (name: string, suffix = 'CV') =>
  `${(name || 'CV').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')}_${suffix.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')}.pdf`;

/** A list from the API (always an array, even when the server sends null). */
export const getList = async <T>(path: string): Promise<T[]> =>
  (await api<T[] | null>('GET', path)) ?? [];

export async function upload(file: File, folder: string): Promise<Media> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('folder', folder);
  return api<Media>('POST', 'media', fd);
}

/** A readable message for a failed request. */
export const errorMessage = (e: unknown) =>
  e instanceof ApiError ? (e.fields.file ?? e.message) : e instanceof Error ? e.message : String(e);

/* ------------------------------------------------------------------ media references */

/** Images bundled with the site are referenced as `asset:apps/<file>`. */
export const isBundled = (v?: string) => typeof v === 'string' && v.startsWith('asset:');
/** A URL the admin can show for a media reference (bundled images via /site-assets/). */
export const previewSrc = (v?: string) =>
  v && isBundled(v) ? `/site-assets/${v.slice(6)}` : (v ?? '');
export const isImageRef = (v?: string) =>
  typeof v === 'string' && /^(https?:|\/media\/|asset:)/.test(v) && !/\.(json|pdf)(\?|$)/i.test(v);

/* ------------------------------------------------------------------ types */

interface Meta {
  position?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Education {
  school: string;
  course: string;
  period: string;
  short?: string;
}

export interface Profile {
  name: string;
  headline: string;
  city: string;
  intro: string;
  about: string;
  contact: { email: string; linkedin: string; github: string; resume: string };
  education: Education[];
  // Kept for the schema; the site does not show them.
  status?: string;
  now?: string;
  writing?: string[];
  certifications?: string[];
}

export interface Company extends Meta {
  id: string;
  company: string;
  role: string;
  start: number;
  location: string;
  period?: string;
  apps?: string[];
  stack?: string[];
  highlights?: string[];
}

export interface Project extends Meta {
  id: string;
  name: string;
  url: string;
  summary: string;
  stack: string[];
  logo?: string;
}

export interface Shot {
  url: string;
  caption: string;
}

export interface Showcase {
  logo: string;
  about: string;
  stack: string[];
  shots: Shot[];
  accent: string;
  shotSeconds?: number;
  liveSeconds?: number;
  personal?: boolean;
  store?: {
    title: string;
    publisher: string;
    downloads: string;
    rating?: string;
    reviews?: string;
  } | null;
  site?: { url: string; title: string } | null;
}

export type LinkKey = 'playStore' | 'appStore' | 'web';

export interface App extends Meta {
  id: string;
  name: string;
  company: string;
  scene: string;
  downloads?: number | null;
  badge?: string;
  summary: string;
  role?: string;
  links: Partial<Record<LinkKey, string>> & { primary?: LinkKey | '' };
  showcase?: Showcase | null;
}

export interface LottieInfo {
  fr: number;
  ip: number;
  op: number;
  w: number;
  h: number;
  layers: number;
}

export interface Animation extends Meta {
  id: string;
  name: string;
  scene?: string;
  description?: string;
  file?: string;
  info?: LottieInfo;
  wired: boolean;
}

export interface Media {
  id: string;
  name: string;
  path: string;
  url: string;
  contentType: string;
  size: number;
  createdAt: string;
}

/** A note a visitor sent with the site's feedback form. */
export interface Feedback {
  id: string;
  at: string;
  rating?: number;
  /** Empty when they only rated. */
  message?: string;
  name?: string;
  email?: string;
  page?: string;
}

export interface PublishRecord {
  id: string;
  at: string;
  status: 'triggered' | 'skipped' | 'failed';
  message?: string;
}

/* ------------------------------------------------------------------ CV */

export interface Resume {
  name: string;
  headline?: string;
  phone: string;
  email: string;
  location?: string;
  links: Array<{ label: string; url: string }>;
  summary?: string;
  skills: Array<{ name: string; items: string[] }>;
  experience: Array<{
    title: string;
    company: string;
    location?: string;
    period: string;
    points: string[];
  }>;
  projects: Array<{ name: string; link?: string; role?: string; points: string[] }>;
  education: Array<{ school: string; degree: string; period: string; details?: string }>;
  achievements: Array<{ title: string; detail?: string; link?: string }>;
  sections?: Array<{ title: string; points: string[] }>;
  order?: string[];
  updatedAt?: string;
  publishedAt?: string;
}

export interface ResumeState {
  draft: Resume;
  publishedAt: string | null;
  unpublished: boolean;
  aiEnabled: boolean;
}

export interface Match {
  score: number;
  summary: string;
  matched: string[];
  missing: string[];
}

export interface TailoredResume {
  id: string;
  title: string;
  jobDescription: string;
  match: Match;
  changes: string[];
  resume: Resume;
  /** The CV it was tailored from (older tailorings: absent). */
  base?: Resume;
  model: string;
  createdAt: string;
}

/** Drop undefined values and empty optional objects before sending. */
export function tidy<T>(v: T): T {
  if (Array.isArray(v)) return v.map(tidy) as T;
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      if (x === undefined) continue;
      if (x === null && !['showcase', 'downloads'].includes(k)) continue;
      out[k] = tidy(x);
    }
    return out as T;
  }
  return v;
}
