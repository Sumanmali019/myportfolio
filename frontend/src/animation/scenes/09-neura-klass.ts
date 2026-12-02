/**
 * 09c · Neura Dynamics, 2025–26: Klass Online, in the same format as chapters 03 and 05
 * (scenes/desk-build.ts). After the Tech Lead day, the big monitor shows
 * the app, its real screens on a carousel, then its Play Store listing goes live and the desk
 * phone stamps the downloads badge. The cloud chapter follows (scenes/09-cicd.ts).
 * Scroll-driven, so it reverses.
 */
import { neuraShowcaseOf } from '../../content/showcase';
import { liveAt } from '../screens/app-build';
import { appCard } from '../screens/app-card';
import { deskBuildScene } from './desk-build';
import { mountApps } from './shared';

const APPS = neuraShowcaseOf('09-neura-klass');
const BUILD = { start: 0, end: 0.95 };

export default deskBuildScene({
  id: '09-neura-klass',
  apps: APPS,
  build: BUILD,
  // Late morning into the afternoon.
  day: [
    [0, 630],
    [1, 780],
  ],
  more: (svg, data) =>
    mountApps(svg, data, appCard, {
      'klass-online': liveAt(APPS, 'klass-online', BUILD.start, BUILD.end),
    }),
});
