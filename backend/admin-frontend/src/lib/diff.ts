// What a tailored CV changed, line by line, compared with the CV it came from.
import type { Resume } from './api';

/** Link markup removed: "[QOMIX](https://…)" → "QOMIX". */
export const plain = (s: string) => s.replace(/\[([^[\]]+)\]\(([^()\s]+)\)/g, '$1');

const words = (s: string) =>
  new Set(
    plain(s)
      .toLowerCase()
      .match(/[a-z0-9%+#.]+/g) ?? [],
  );

function similarity(a: string, b: string) {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return common / (A.size + B.size - common);
}

export type LineKind = 'same' | 'reworded' | 'new';
export interface Line {
  kind: LineKind;
  text: string;
  /** The original line, when reworded. */
  was?: string;
}
export interface LinesDiff {
  lines: Line[];
  /** Original lines the tailored version left out. */
  removed: string[];
}

/** Pair each new line with the original it most resembles (each original used once). */
export function diffLines(base: string[], next: string[]): LinesDiff {
  const used = new Set<number>();
  const norm = (s: string) => plain(s).trim().toLowerCase();
  const lines = next.map((text): Line => {
    const exact = base.findIndex((b, i) => !used.has(i) && norm(b) === norm(text));
    if (exact >= 0) {
      used.add(exact);
      return { kind: 'same', text };
    }
    let best = -1;
    let score = 0.3;
    base.forEach((b, i) => {
      if (used.has(i)) return;
      const s = similarity(b, text);
      if (s > score) [best, score] = [i, s];
    });
    if (best >= 0) {
      used.add(best);
      return { kind: 'reworded', text, was: base[best] };
    }
    return { kind: 'new', text };
  });
  return { lines, removed: base.filter((_, i) => !used.has(i)) };
}

export interface Block {
  title: string;
  subtitle?: string;
  diff: LinesDiff;
}

export interface ResumeDiff {
  headline?: { was?: string; now?: string };
  summary?: { was?: string; now?: string };
  skills: { kept: string[]; removed: string[]; groups: Array<{ name: string; items: string[] }> };
  experience: Block[];
  projects: Block[];
  /** Projects the tailored CV left out. */
  projectsLeftOut: string[];
  /** Lines changed (reworded or new) plus lines removed. */
  changed: number;
}

export function diffResume(base: Resume, next: Resume): ResumeDiff {
  const changedText = (a?: string, b?: string) =>
    plain(a ?? '').trim() !== plain(b ?? '').trim() ? { was: a, now: b } : undefined;

  const baseSkills = (base.skills ?? []).flatMap((g) => g.items);
  const nextSkills = new Set(
    (next.skills ?? []).flatMap((g) => g.items.map((s) => s.toLowerCase())),
  );
  const skills = {
    kept: baseSkills.filter((s) => nextSkills.has(s.toLowerCase())),
    removed: baseSkills.filter((s) => !nextSkills.has(s.toLowerCase())),
    groups: next.skills ?? [],
  };

  const experience = (next.experience ?? []).map((e, i) => {
    const b =
      base.experience?.find((x) => x.title === e.title && x.company === e.company) ??
      base.experience?.[i];
    return {
      title: e.title,
      subtitle: `${e.company} · ${e.period}`,
      diff: diffLines(b?.points ?? [], e.points ?? []),
    };
  });
  const projects = (next.projects ?? []).map((p) => {
    const b = base.projects?.find((x) => x.name === p.name);
    return { title: p.name, subtitle: p.role, diff: diffLines(b?.points ?? [], p.points ?? []) };
  });
  const kept = new Set((next.projects ?? []).map((p) => p.name));
  const projectsLeftOut = (base.projects ?? []).filter((p) => !kept.has(p.name)).map((p) => p.name);

  const headline = changedText(base.headline, next.headline);
  const summary = changedText(base.summary, next.summary);
  const count = (bs: Block[]) =>
    bs.reduce(
      (n, b) => n + b.diff.lines.filter((l) => l.kind !== 'same').length + b.diff.removed.length,
      0,
    );
  return {
    headline,
    summary,
    skills,
    experience,
    projects,
    projectsLeftOut,
    changed: count(experience) + count(projects) + (headline ? 1 : 0) + (summary ? 1 : 0),
  };
}
