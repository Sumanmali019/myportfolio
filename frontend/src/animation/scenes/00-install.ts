/**
 * 00 · Hello — Suman's waving avatar on the night sky, with a
 * "Hi! Welcome to my portfolio" bubble. The drawing is in the scene SVG;
 * the wave motion comes from `avatar-hand-wave.motion.json`.
 *
 * The wave plays on the shared idle clock (first frame only with reduced motion). The bubble
 * pops away as soon as you scroll; the stars set as the hold advances. The avatar is the `me`
 * part, so the transition glides it into its place at the Jadavpur gate (chapter 01).
 */
import type { SceneModule } from '../engine/types';
import { easeIn, progress } from '../../lib/math';
import { bindLottie, type LottieAnimation } from '../../lib/lottie';
import { qs, qsa, setAttr, setScale } from '../../lib/svg';
import waveJson from '../../assets/lottie/avatar-hand-wave.motion.json';
import { takeOver } from './shared';

const WAVE = waveJson as unknown as LottieAnimation;

let wave: ((frame: number) => void) | null = null;
let bubble: SVGGraphicsElement | null = null;
let stars: SVGGraphicsElement | null = null;

/** The bubble holds 5 lines of about 37 characters (as drawn in scripts/art/generate-scenes.mjs). */
const LINE = 37;
const LINES = 5;

/**
 * Break `text` into at most LINES lines of at most LINE characters, at spaces: a line also ends
 * after a sentence once it is fairly full, and where the admin typed a line break.
 */
export function wrapGreeting(text: string): string[] {
  const out: string[] = [];
  for (const para of text.trim().split(/\n+/)) {
    let line = '';
    for (const word of para.trim().split(/\s+/)) {
      if (line && (line + ' ' + word).length > LINE) {
        out.push(line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
      if (/[.!?]$/.test(line) && line.length >= LINE * 0.65) {
        out.push(line);
        line = '';
      }
    }
    if (line) out.push(line);
  }
  if (out.length <= LINES) return out;
  const kept = out.slice(0, LINES);
  kept[LINES - 1] = `${kept[LINES - 1]!.replace(/[\s.,;:!?—-]+$/, '')}…`;
  return kept;
}

/**
 * The bubble's text is the profile's greeting (`profile.intro`, set in the admin): the drawn
 * lines are replaced by it, wrapped to fit, in the same place and style.
 */
function writeGreeting(svg: SVGSVGElement, greeting: string | undefined): void {
  const drawn = qsa<SVGTextElement>(svg, '[data-greeting-line]');
  const first = drawn[0];
  if (!first || !greeting?.trim()) return;
  const lines = wrapGreeting(greeting);
  const y0 = Number(first.getAttribute('y'));
  const step = Number(first.getAttribute('data-step')) || 28;
  for (const [i, text] of lines.entries()) {
    const el = first.cloneNode(false) as SVGTextElement;
    el.setAttribute('y', String(y0 + i * step));
    el.setAttribute('data-greeting-line', String(i));
    el.textContent = text;
    first.parentNode!.insertBefore(el, first);
  }
  for (const el of drawn) el.remove();
}

const scene: SceneModule = {
  id: '00-intro',
  prepare(svg, { data }) {
    takeOver(svg);
    writeGreeting(svg, data.profile.intro);
    const lottie = qs(svg, '[data-lottie="avatar-wave"]');
    wave = lottie ? bindLottie(lottie, WAVE) : null;
    bubble = qs(svg, '[data-greeting-bubble]');
    stars = qs(svg, '[data-stars]');
  },
  update({ hold, idle, reduced }) {
    wave?.(reduced ? 0 : (idle * WAVE.fr) % (WAVE.op - WAVE.ip));
    if (bubble) setScale(bubble, 1 - easeIn(progress(hold, 0.15, 0.3)));
    if (stars) setAttr(stars, 'transform', `translate(0 ${(easeIn(hold) * 120).toFixed(1)})`);
  },
};

export default scene;
