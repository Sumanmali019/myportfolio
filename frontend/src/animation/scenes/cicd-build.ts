/**
 * A "something new I learned" chapter between the Neura products (chapters 09-cicd and
 * 09-cicd-delivery): the same desk and big monitor as the chapters around it
 * (scenes/desk-build.ts), a card naming what he learned, then its platforms one after another.
 * For each, its real console screens flash by (fast; content/showcase.ts → `ciCdShowcase`,
 * screens/app-build.ts), then its own UI plays slowly on the monitor (screens/cloud-flow.ts).
 * Scroll-driven, so it all reverses.
 */
import { SECONDS as chapters } from '../../content/pacing';
import { ciCdShowcase, type Showcase } from '../../content/showcase';
import type { Screen, SceneModule } from '../engine/types';
import { appWindows } from '../screens/app-build';
import { azureDevOps, azurePortal, cloudRunDeploy, githubActions } from '../screens/cloud-flow';
import { deskBuildScene } from './desk-build';

type Ui = typeof azurePortal;
/** Each platform's own UI, by its key in `ciCdShowcase`. */
const UI: Record<string, Ui> = {
  azure: azurePortal,
  gcp: cloudRunDeploy,
  'azure-devops': azureDevOps,
  'github-actions': githubActions,
};

export function cicdScene(opts: {
  id: '09-cicd' | '09-cicd-delivery';
  /** The platforms, in order, with the line each gets on the card. */
  platforms: Array<[key: string, note: string]>;
  preface: { file: string; kicker: string; title: string; about: string; footer: string };
  /** The desk clock through the chapter: [hold, minutes] stops (scenes/desk-build.ts). */
  day: Array<[number, number]>;
}): SceneModule {
  const seconds = chapters[opts.id];
  /** The intro card, then the platforms, done just before the chapter ends. */
  const PREFACE = 1.8 / seconds;
  const END = 0.97;
  const apps = opts.platforms.flatMap(([k]) => ciCdShowcase.filter((s) => s.key === k));
  /** Each platform's window: its screens from `a`, then its own UI from `live` to `b`. */
  const windows = appWindows(apps, PREFACE, END);
  /** While a platform's own UI plays, the screenshot screen is hidden (the last one stays). */
  const gaps: Array<[number, number]> = windows.map((w, i) => [
    w.live,
    i === windows.length - 1 ? Infinity : w.b,
  ]);
  const note = (s: Showcase) => opts.platforms.find(([k]) => k === s.key)?.[1] ?? '';
  return deskBuildScene({
    id: opts.id,
    apps,
    build: {
      start: 0,
      learnEnd: PREFACE,
      end: END,
      gaps,
      preface: {
        ...opts.preface,
        accent: '#3fa9d6',
        items: apps.map((s) => ({ logo: s.logo, name: s.name, note: note(s) })),
        logosOnly: true,
        unit: 'platforms',
      },
    },
    day: opts.day,
    // Beneath the screenshot screen, which hides itself for each platform's own UI.
    extra: (monitor): Screen => {
      const screens = apps.flatMap((s, i) => {
        const make = UI[s.key];
        const w = windows[i]!;
        return make ? [make(monitor, [w.live, w.b], i === apps.length - 1 ? Infinity : w.b)] : [];
      });
      return { update: (ctx) => screens.forEach((s) => s.update(ctx)) };
    },
  });
}
