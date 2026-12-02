import path from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// Builds into ../web/admin, which the Go binary embeds (web/embed.go). `npm run dev` proxies the
// API to a backend on :8099 (docker compose) — override with ADMIN_API.
const api = process.env.ADMIN_API ?? 'http://localhost:8099';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  build: { outDir: '../web/admin', emptyOutDir: true, chunkSizeWarningLimit: 700 },
  server: {
    proxy: { '/api': api, '/media': api, '/site-assets': api },
  },
});
