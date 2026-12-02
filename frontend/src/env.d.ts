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
