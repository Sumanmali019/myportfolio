/**
 * 15 · Departures — a split-flap board flips letter by letter to LET'S CONNECT.
 * Its rows are the real contact links: each row is a `[data-link]` rect, so LinkLayer puts a
 * focusable control exactly over it. The first row is his email address itself, in capitals
 * (its button copies it). "See my CV" and "Replay the journey" grow in. On phones those two
 * buttons go: the board gets a fifth row, REPLAY, instead (the CV is in the player bar).
 * Above his head, a speech bubble asks how the journey was: the feedback form
 * (FeedbackForm.astro), placed by LinkLayer over the `[data-link="feedback"]` band drawn here.
 */
import type { SceneModule } from '../engine/types';
import { clamp, easeOut, progress } from '../../lib/math';
import { boxOf, qs, qsa, setScale, setText, svgEl, svgText } from '../../lib/svg';

const FLAPS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const ROWS: Array<[key: string, label: string]> = [
  // The email row shows the address (data.profile.contact.email, in capitals, set in prepare).
  ['email', ''],
  ['linkedin', 'LINKEDIN'],
  ['github', 'GITHUB'],
  ['resume', 'RESUME'],
];
/** Phones only: replay the journey from a row on the board. */
const REPLAY_ROW: [key: string, label: string] = ['restart', 'REPLAY'];

interface Flap {
  el: SVGTextElement;
  final: string;
  at: number;
  seed: number;
}

let flaps: Flap[] = [];
let ctas: SVGGraphicsElement[] = [];

function flapRow(
  parent: Element,
  x: number,
  y: number,
  cell: number,
  text: string,
  at: number,
  cols: number,
  size: number,
): Flap[] {
  const out: Flap[] = [];
  const chars = text.padEnd(cols, ' ').slice(0, cols);
  for (let i = 0; i < cols; i++) {
    svgEl(
      'rect',
      {
        x: x + i * cell,
        y: y - size * 1.05,
        width: cell - 2,
        height: size * 1.4,
        rx: 2,
        fill: '#22263b',
      },
      parent,
    );
    svgEl(
      'rect',
      { x: x + i * cell, y: y - size * 0.36, width: cell - 2, height: 1.2, fill: '#14172a' },
      parent,
    );
    const el = svgText(parent, x + i * cell + (cell - 2) / 2, y, '', {
      'font-size': size,
      fill: '#f2b84b',
      'text-anchor': 'middle',
    });
    out.push({ el, final: chars[i]!, at: at + i * 0.012, seed: i * 7 + text.length });
  }
  return out;
}

const scene: SceneModule = {
  id: '15-departures',
  prepare(svg, { layout, data }) {
    flaps = [];
    const small = layout === 'mobile';
    ctas = qsa(svg, '[data-cta]');
    // Phones: no big buttons under the board (REPLAY is a row on it), more room for the bubble.
    if (small) {
      for (const c of ctas) c.remove();
      ctas = [];
    }
    const rows = small ? [...ROWS, REPLAY_ROW] : ROWS;
    const board = qs(svg, '[data-board]');
    if (!board) return;
    const b = boxOf(board);
    const parent = board.parentElement!;
    const cols = small ? 13 : 16;
    const cell = (b.w - (small ? 24 : 48)) / cols;
    const size = cell * 0.78;
    const x = b.x + (small ? 12 : 24);
    flaps.push(
      ...flapRow(
        parent,
        x,
        b.y + size * (small ? 3.9 : 2.5),
        cell,
        "LET'S CONNECT",
        0.04,
        cols,
        size,
      ),
    );
    const rowSize = size * 0.62;
    const rowCell = cell * 0.62;
    const rowCols = 9;
    const email = data.profile.contact.email;
    // Room for the row's text left of its button.
    const rowRoom = b.w - (small ? 12 : 36) - (small ? 84 : 120);
    rows.forEach(([key, label], i) => {
      const text = key === 'email' ? email.toUpperCase() : label;
      const cols = key === 'email' ? text.length : rowCols;
      const c = key === 'email' ? Math.min(rowCell, rowRoom / text.length) : rowCell;
      const sz = rowSize * (c / rowCell);
      const ry = b.y + size * (small ? 5.6 : 4.2) + i * rowSize * 2.3;
      svgEl(
        'rect',
        {
          x: x - 6,
          y: ry - rowSize * 0.4,
          width: b.w - (small ? 12 : 36),
          height: rowSize * 2,
          rx: 6,
          fill: '#1b1f33',
          'data-link': key,
        },
        parent,
      );
      flaps.push(...flapRow(parent, x, ry + rowSize * 1.05, c, text, 0.3 + i * 0.06, cols, sz));
    });
    // The feedback bubble's anchor: a thin band just above his head, centred on him. The bubble
    // sits on it and grows upwards; its tail points down at him.
    const me = qs(svg, '[data-id="me"]');
    const head = me ? boxOf(me) : null;
    const cx = head && head.w > 0 ? head.x + head.w / 2 : small ? 195 : 250;
    const top = head && head.h > 0 ? head.y : small ? 668 : 575;
    const w = small ? 360 : 420;
    svgEl(
      'rect',
      {
        x: Math.max(small ? 15 : 30, cx - w / 2),
        y: top - (small ? 6 : 10),
        width: w,
        height: 2,
        fill: 'none',
        'data-link': 'feedback',
      },
      svg,
    );
  },
  update({ hold, reduced }) {
    for (const f of flaps) {
      const k = reduced ? 1 : clamp(progress(hold, f.at, f.at + 0.1));
      if (k >= 1 || f.final === ' ') {
        setText(f.el, k > 0 || reduced ? f.final : '');
      } else if (k <= 0) {
        setText(f.el, '');
      } else {
        setText(f.el, FLAPS[(f.seed + Math.floor(k * 23)) % FLAPS.length]!);
      }
    }
    ctas.forEach((c, i) =>
      setScale(c, reduced ? 1 : easeOut(progress(hold, 0.55 + i * 0.06, 0.65 + i * 0.06), 1.6)),
    );
  },
};

export default scene;
