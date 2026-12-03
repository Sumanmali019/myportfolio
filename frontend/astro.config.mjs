// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { readFile, writeFile } from 'node:fs/promises';

// Set SITE_URL to the production URL (custom domain or workers.dev fallback).
const site = process.env.SITE_URL ?? 'https://sumanmaliportfolio.site';
// Project Pages live under /<repo>/. Leave unset ('/') for Vercel and local preview.
const base = process.env.BASE_PATH ?? '/';

/**
 * Fills the feedback API's origin into the CSP in dist/_headers (connect-src), so the feedback
 * form (FeedbackForm.astro) may post to it. Same URL as src/pages/index.astro uses.
 * @returns {import('astro').AstroIntegration}
 */
function feedbackCsp() {
  return {
    name: 'feedback-csp',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const file = new URL('_headers', dir);
        const api = process.env.FEEDBACK_API_URL || process.env.CONTENT_API_URL;
        const origin = api ? new URL(api).origin : '';
        const text = await readFile(file, 'utf8').catch(() => null);
        if (text)
          await writeFile(file, text.replace(/ ?__FEEDBACK_ORIGIN__/g, origin ? ` ${origin}` : ''));
      },
    },
  };
}

export default defineConfig({
  site,
  base,
  output: 'static',
  compressHTML: true,
  trailingSlash: 'ignore',
  integrations: [sitemap({ filter: (page) => !page.includes('/404') }), feedbackCsp()],
  build: {
    // Stylesheets are inlined so the first paint needs no extra round trip (CSP allows inline
    // styles, not scripts).
    inlineStylesheets: 'always',
    assets: '_astro',
  },
  vite: {
    build: {
      // Never inline scene SVGs or scripts as data: URIs — they must be cacheable files under /_astro.
      assetsInlineLimit: 0,
    },
  },
});
