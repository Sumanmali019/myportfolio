/**
 * Optional per-transition plans, keyed `"<from scene id>><to scene id>"`:
 *   keep   pair objects with the same id (default true): they stay put, or move if their
 *          place or size changed
 *   pin    ids that stay exactly where they are, whatever their measured boxes say (e.g. a
 *          monitor whose screen content differs): A's copy, then B's at the midpoint
 *   move   extra pairs with different ids: [aId, bId] — A's object moves to B's
 *   morph  [[aIds], [bIds], delay]: those A objects take apart while the B ones build in their
 *          place (a sofa into desk drawers, a window into a shop front); delay in transition units
 * Anything not listed comes apart (A) or builds (B) on its own.
 */
export interface TransitionPlanSpec {
  keep?: boolean;
  pin?: string[];
  move?: Array<[string, string]>;
  morph?: Array<[string[], string[], number]>;
}

export const PLANS: Record<string, TransitionPlanSpec> = {
  // Tech Lead day → Klass Online: the same desk, so the monitor and the desk stay put.
  '09-leading>09-neura-klass': { pin: ['monitor', 'desk', 'typing'] },
  // Then products and what he learned in turn, all at the same desk, his hands on the keyboard:
  // Klass Online, cloud, MeritHyre, testing & CI/CD, Ayantra.
  '09-neura-klass>09-cicd': { pin: ['monitor', 'desk', 'typing'] },
  '09-cicd>09-neura-merithyre': { pin: ['monitor', 'desk', 'typing'] },
  '09-neura-merithyre>09-cicd-delivery': { pin: ['monitor', 'desk', 'typing'] },
  '09-cicd-delivery>09-neura-apps': { pin: ['monitor', 'desk', 'typing'] },
};

export const planFor = (from: string, to: string): TransitionPlanSpec =>
  PLANS[`${from}>${to}`] ?? {};
