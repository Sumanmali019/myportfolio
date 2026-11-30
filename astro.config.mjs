// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Set SITE_URL to the production URL (Cloudflare Pages project or your own domain).
const site = process.env.SITE_URL ?? 'https://myportfolio.sumanmali019.workers.dev';
// Project Pages live under /<repo>/. Leave unset ('/') for Vercel and local preview.
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  site,
  base,
  output: 'static',
  compressHTML: true,
  trailingSlash: 'ignore',
  integrations: [sitemap({ filter: (page) => !page.includes('/404') })],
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
