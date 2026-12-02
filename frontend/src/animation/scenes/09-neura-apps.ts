/**
 * 09 · Neura Dynamics, 2026: Ayantra, the last of the Neura chapters — in the same format as
 * chapters 03 and 05 (scenes/desk-build.ts). After the testing & CI/CD chapter, the big monitor
 * shows what it is, its real screens on a carousel, then it goes live on its Play Store listing
 * (its desk phone stamps the downloads badge); then the "see them live" shelf with all of
 * Neura's products (content/live.ts). Scroll-driven, so it all reverses.
 */
import { doneAt, SECONDS as chapter } from '../../content/pacing';
import { neuraShowcaseOf } from '../../content/showcase';
import { liveAt } from '../screens/app-build';
import { appCard } from '../screens/app-card';
import { deskBuildScene } from './desk-build';
import { mountApps } from './shared';

const APPS = neuraShowcaseOf('09-neura-apps');
const SECONDS = chapter['09-neura-apps'];
/** Everything done before the shelf comes up (content/live.ts). */
const DONE = doneAt(SECONDS);
const BUILD = { start: 0, end: DONE - 0.02 };

export default deskBuildScene({
  id: '09-neura-apps',
  apps: APPS,
  build: BUILD,
  // Dusk with Ayantra, and night by the time the shelf comes up.
  day: [
    [0, 1050],
    [DONE, 1230],
    [1, 1290],
  ],
  more: (svg, data) =>
    mountApps(svg, data, appCard, {
      ayantra: liveAt(APPS, 'ayantra', BUILD.start, BUILD.end),
    }),
});
