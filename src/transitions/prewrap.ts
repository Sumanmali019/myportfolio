/**
 * Build-time twin of collectObjects' wrapping (parts.ts): wraps every part of an SVG's objects
 * in `<g class="pt">` ahead of time, for the intro scene that is inlined in the HTML.
 *
 * Wrapping at boot moves the intro's elements (out of the DOM and back in), and the browser
 * then counts their text as newly painted: the page's Largest Contentful Paint (the greeting)
 * waited for the whole engine to boot. Pre-wrapped, wrap() finds every part already in its
 * `g.pt` and moves nothing. The result is the same tree the browser would have built.
 *
 * Runs in Node (Astro frontmatter), on svgo's parser: no DOM.
 */
import { parseSvg } from 'svgo/lib/parser.js';
import { stringifySvg } from 'svgo/lib/stringifier.js';
import { isAvatar, LOOK_THROUGH, NOT_DRAWN } from './parts';

interface XElement {
  type: 'element';
  name: string;
  attributes: Record<string, string>;
  children: XNode[];
}
type XNode = XElement | { type: string; children?: XNode[] };

const isEl = (n: XNode): n is XElement => n.type === 'element';
const hasClass = (el: XElement, c: string) => (el.attributes.class ?? '').split(/\s+/).includes(c);
const drawn = (el: XElement) =>
  el.children.filter((c): c is XElement => isEl(c) && !NOT_DRAWN.has(c.name));

/** Mirrors partElements(): the node holding the parts, and the parts. */
function partsOf(obj: XElement): [XElement, XElement[]] {
  let node = obj;
  let kids = drawn(node);
  while (kids.length === 1 && LOOK_THROUGH.has(kids[0]!.name)) {
    node = kids[0]!;
    kids = drawn(node);
  }
  return [node, kids];
}

/** Mirrors wrap(). */
function wrap(parent: XElement, el: XElement): void {
  if (el.name === 'g' && hasClass(el, 'pt')) return;
  if (parent.name === 'g' && hasClass(parent, 'pt')) return;
  const i = parent.children.indexOf(el);
  parent.children[i] = { type: 'element', name: 'g', attributes: { class: 'pt' }, children: [el] };
}

/** Mirrors collectObjects(): top-level `[data-id]` elements, not `data-static`, not Suman. */
function visit(node: XNode): void {
  for (const c of node.children ?? []) {
    if (!isEl(c)) continue;
    const id = c.attributes['data-id'];
    if (id === undefined) {
      visit(c);
      continue;
    }
    // An object: nested [data-id]s are not objects of their own, so no need to look inside.
    if ('data-static' in c.attributes || isAvatar(id, 'data-view' in c.attributes)) continue;
    const [holder, parts] = partsOf(c);
    for (const p of parts) wrap(holder, p);
  }
}

export function prewrapParts(svg: string): string {
  const root = parseSvg(svg) as XNode;
  visit(root);
  return stringifySvg(root as never, {});
}
