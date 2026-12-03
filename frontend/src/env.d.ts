/// <reference types="astro/client" />

declare module '*.svg?raw' {
  const content: string;
  export default content;
}

// svgo's parser and stringifier (build time only: src/animation/transitions/prewrap.ts).
declare module 'svgo/lib/parser.js' {
  export function parseSvg(data: string, from?: string): unknown;
}
declare module 'svgo/lib/stringifier.js' {
  export function stringifySvg(data: unknown, config?: object): string;
}

interface ImportMetaEnv {
  /**
   * Google tag id (src/lib/analytics.ts): a GA4 id ("G-…") or a Tag Manager container
   * ("GTM-…"). Unset: the site's own GA4 stream; set it empty to turn analytics off.
   */
  readonly PUBLIC_GOOGLE_TAG_ID?: string;
}
