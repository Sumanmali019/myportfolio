/**
 * 09 · Neura Dynamics, 2026: MeritHyre, in the same format as chapters 03 and 05
 * (scenes/desk-build.ts). After the cloud chapter, the big monitor shows what it is and its real
 * pages one at a time, then it is deployed; then its Twilio SMS integration: the A2P 10DLC
 * onboarding ticks off step by step, the connection tests OK and saves (screens/twilio-10dlc.ts).
 * The testing & CI/CD chapter follows, then Ayantra. Scroll-driven, so it reverses.
 */
import { SECONDS as chapter } from '../../content/pacing';
import { neuraShowcaseOf } from '../../content/showcase';
import { twilio10dlc } from '../screens/twilio-10dlc';
import { deskBuildScene } from './desk-build';

const SECONDS = chapter['09-neura-merithyre'];
const TWILIO = 3.4;
/** Twilio is done just before the chapter ends. */
const DONE = 0.97;
const BUILDS = SECONDS * DONE - TWILIO - 0.4;
const BUILD = { start: 0, end: BUILDS / SECONDS, stop: (BUILDS + 0.2) / SECONDS };

export default deskBuildScene({
  id: '09-neura-merithyre',
  apps: neuraShowcaseOf('09-neura-merithyre'),
  build: BUILD,
  // The afternoon, after the cloud chapter.
  day: [
    [0, 840],
    [1, 960],
  ],
  extra: (monitor) => twilio10dlc(monitor, [DONE - TWILIO / SECONDS, DONE]),
});
