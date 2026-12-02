/**
 * Content from the admin (backend/, published bundle pulled at build time by
 * scripts/content/pull.mjs into remote.json). When there is none (remote.json is `{}`), the
 * site uses the content files as they are; when there is, it replaces them here — and
 * schema.ts still validates the result, so bad content fails the build, never the live site.
 *
 * This module is build-time only (profile, links, the shelf). What the monitors show on the
 * client comes from remote-apps.json instead (showcase.ts), so this bundle never ships to the
 * browser.
 */
import raw from './remote.json' with { type: 'json' };
import type { ProfileInput } from './schema';

interface RemoteLinks {
  playStore?: string;
  appStore?: string;
  web?: string;
  primary?: 'playStore' | 'appStore' | 'web' | '';
}
export interface RemoteShowcase {
  logo: string;
  about: string;
  stack?: string[];
  shots?: Array<{ url: string; caption: string }>;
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
  };
  site?: { url: string; title: string };
}
export interface RemoteApp {
  id: string;
  name: string;
  company: string;
  scene: string;
  downloads?: number | null;
  badge?: string;
  summary: string;
  role?: string;
  links?: RemoteLinks;
  showcase?: RemoteShowcase | null;
}
/** The CV published from the admin (backend/internal/domain/resume.go). */
export interface RemoteResume {
  name: string;
  phone: string;
  email: string;
  links?: Array<{ label: string; url: string }>;
  skills?: Array<{ name: string; items: string[] }>;
  experience?: Array<{ title: string; company: string; period: string; points?: string[] }>;
  projects?: Array<{ name: string; link?: string; role?: string; points?: string[] }>;
  education?: Array<{ school: string; degree: string; period: string }>;
  achievements?: Array<{ title: string; detail?: string; link?: string }>;
  sections?: Array<{ title: string; points?: string[] }>;
  order?: string[];
}
interface RemoteBundle {
  version: string;
  profile: Omit<ProfileInput, 'experience' | 'projects' | 'apps'>;
  companies: Array<ProfileInput['experience'][number] & { id: string }>;
  projects: Array<Omit<ProfileInput['projects'][number], 'key'> & { id: string; logo?: string }>;
  apps: RemoteApp[];
  resume?: RemoteResume;
}

const bundle = raw as Partial<RemoteBundle>;
/** The published bundle, or null when the site builds from its own content files. */
export const remote: RemoteBundle | null = bundle.profile ? (bundle as RemoteBundle) : null;

/** The link the site shows first for an app (the admin's "main link"). */
export function primaryLink(l: RemoteLinks = {}): string | undefined {
  const chosen = l.primary ? l[l.primary] : undefined;
  return chosen || l.playStore || l.appStore || l.web || undefined;
}

/** The profile, with the admin's content in place of the file's when there is any. */
export function withRemoteProfile<T extends ProfileInput>(local: T): T {
  if (!remote) return local;
  const strip = <O extends object>(o: O) => {
    const {
      id: _id,
      position: _p,
      createdAt: _c,
      updatedAt: _u,
      ...rest
    } = o as O & {
      id?: string;
      position?: number;
      createdAt?: string;
      updatedAt?: string;
    };
    return rest;
  };
  const { updatedAt: _updated, ...p } = remote.profile as typeof remote.profile & {
    updatedAt?: string;
  };
  return {
    ...local,
    ...p,
    experience: remote.companies.map(strip),
    projects: remote.projects.map((pr) => {
      const { logo: _logo, ...rest } = strip(pr);
      return { key: pr.id, ...rest };
    }),
    apps: remote.apps.map((a) => ({
      key: a.id,
      name: a.name,
      company: a.company,
      scene: a.scene,
      summary: a.summary,
      ...(a.downloads != null ? { downloads: a.downloads } : {}),
      ...(a.badge ? { badge: a.badge } : {}),
      ...(a.role ? { role: a.role } : {}),
      ...(primaryLink(a.links) ? { url: primaryLink(a.links) } : {}),
    })),
  } as T;
}

/** A project's logo set in the admin, if any. */
export const remoteProjectLogo = (key: string): string | undefined =>
  remote?.projects.find((p) => p.id === key)?.logo;

const STORE_LABEL = { playStore: 'Google Play', appStore: 'App Store' } as const;

/** An app's other links set in the admin (besides its main one), for the shelf. */
export function remoteAppLinks(key: string): Array<{ label: string; href: string }> {
  const a = remote?.apps.find((x) => x.id === key);
  if (!a?.links) return [];
  const main = primaryLink(a.links);
  return (['playStore', 'appStore', 'web'] as const)
    .map((k) => ({ k, href: a.links?.[k] }))
    .filter(
      (l): l is { k: 'playStore' | 'appStore' | 'web'; href: string } =>
        !!l.href && l.href !== main,
    )
    .map(({ k, href }) =>
      k === 'web'
        ? { label: new URL(href).host.replace(/^www\./, ''), href }
        : { label: STORE_LABEL[k], href },
    );
}
