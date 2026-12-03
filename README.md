# The journey so far — Suman Mali

A scroll-driven, illustrated portfolio. The scroll tells a career rather than a single day:
a production-engineering student at Jadavpur University, then jobs in Kolkata and Hyderabad,
then leading a team remotely, with apps shipped along the way.

The intro is Suman's waving avatar (his Lottie animation) saying hello on a night sky. Scrolling
glides the avatar into its place at the Jadavpur gate in chapter 01.
The rest of the page is built the same way:

- **Counters:** a calendar counter (year, month and city) and a downloads odometer move with the scroll.
- **Route line:** progress shows as stations on a route line; transits are diamonds and the open-source highlight is a star.
- **Art:** everything is flat vector SVG. Nothing fades: parts shrink into and grow from their own centres, and matching objects morph into each other.

Built with **Astro 5** (static output) and **TypeScript (strict)**. **Lenis** handles smooth
scroll, and a small vanilla animation engine (~28 KB gzipped JS in total) does the rest.
Deploys to **Cloudflare Workers** (static assets).

```
frontend/                 the site (Astro) — later sections are relative to this folder
backend/                  the admin API (Go) — see backend/README.md
  admin-frontend/         the admin UI (React + shadcn/ui), built into backend/web/admin
infra/                    CI/CD and cloud pipelines — see infra/README.md
```

## Run it locally

You need **Node 22** with `corepack enable` (it provides the pinned pnpm). For the backend, you
need either **Docker** or **Go 1.26**.

### 1. Frontend (the site): http://localhost:4321

```sh
cd frontend
pnpm install
pnpm dev
```

It runs on its own from `frontend/src/content/`. The backend is optional.

### 2. Backend (API + admin): http://localhost:8099

```sh
cd backend
cp .env.example .env      # local file storage by default, no cloud credentials needed
docker compose up --build
```

For sign-in, set `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH` and `SESSION_SECRET` in `backend/.env`.
Create the hash with `make password` (Go), or without Go:
`docker run --rm -it -v "$PWD:/src" -w /src golang:1.26 go run ./cmd/passwd`.
Put the hash in single quotes, because it contains `$` signs.

With Go 1.26 instead of Docker: `make run`, which serves on http://localhost:8080.

### 3. Admin UI with hot reload: http://localhost:5173

Run this while the backend from step 2 is up:

```sh
cd backend/admin-frontend
npm install
npm run dev               # proxies /api to :8099 (ADMIN_API=http://localhost:8080 for `make run`)
```

The backend already serves the built admin at :8099. Step 3 is only for working on the UI.
When you're done, run `make ui` in `backend/` and commit `backend/web/admin`.

### 4. Build the site from the admin's content

```sh
cd frontend
CONTENT_API_URL=http://localhost:8099 pnpm build && pnpm preview   # http://localhost:4321
```

| What                  | Folder                    | Command                     | URL                   |
| --------------------- | ------------------------- | --------------------------- | --------------------- |
| Site                  | `frontend/`               | `pnpm dev`                  | http://localhost:4321 |
| API + admin (Docker)  | `backend/`                | `docker compose up --build` | http://localhost:8099 |
| API + admin (Go)      | `backend/`                | `make run`                  | http://localhost:8080 |
| Admin UI (hot reload) | `backend/admin-frontend/` | `npm run dev`               | http://localhost:5173 |

---

## Before you launch

The build prints a warning listing every placeholder it finds. Replace them in
`src/content/profile.ts`:

| Field                         | Now                                       |
| ----------------------------- | ----------------------------------------- |
| `contact.email`               | `hello@example.com`                       |
| `contact.github`              | `https://github.com/your-username`        |
| `projects[flutter-pr].url`    | the merged Flutter PR                     |
| `projects[sse-repo].url`      | the SSE vs WebSockets repo                |
| `public/resume.pdf`           | placeholder PDF — drop in the real résumé |
| `SITE_URL` (env) / robots.txt | the production domain                     |

The chapter dates in `src/content/scenes.ts` are positions for the counter. Adjust them if a
milestone month is different. They must stay in order (a unit test checks this). `"now"`
resolves to the build month.

---

## Editing content — `src/content/` only

You never need to touch engine code to change text, links, order or numbers.

| File         | What's in it                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------- |
| `profile.ts` | name, headline, about, experience, **apps (with downloads)**, projects, writing, education, contact |
| `skills.ts`  | skill groups (they become badges stacking on the shelf in "Late nights")                            |
| `beats.ts`   | every speech / thought / screen bubble, per chapter                                                 |
| `scenes.ts`  | chapter order, date, city, station type, palette, scroll weight, SVG file, module, links            |
| `schema.ts`  | zod schemas — **the build fails on invalid content**, with a list of what's wrong                   |

- **Downloads odometer:** the total is the sum of every app's `downloads`. Each app's figure
  is added during its chapter (`apps[].scene`). Apps without a known figure add nothing.
- **Bubbles:** `anchor` must be a `data-anchor` in that chapter's SVGs, for both desktop and
  mobile. A unit test (`tests/unit/svg-contract.test.ts`) checks this.
- **Links:** a scene's `links` are keys from `buildLinks()` in `schema.ts`. They render as
  real `<a>` elements over `[data-link]` rects in the SVG.

---

## Admin portal (`backend/`)

An admin in Go (Firestore + Firebase Storage) for editing the profile, companies, projects,
apps (Play Store, App Store and website links, download counts, monitor screenshots),
animations and uploads without code. **Publish** triggers a site rebuild, and the build pulls
the published content first (`prebuild` → `scripts/content/pull.mjs`, only when
`CONTENT_API_URL` is set). Without it, the site builds from `src/content/` as before. To try it
locally: `cd backend && docker compose up --build` (from the repo root), then open http://localhost:8099. See
[backend/README.md](backend/README.md). Sign-in is a single admin account (`ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH`).

## Adding a chapter

1. **Art:** add `src/assets/scenes/desktop/NN-name.svg` (viewBox `0 0 1440 900`) and
   `src/assets/scenes/mobile/NN-name.svg` (viewBox `0 0 390 844`). Follow the conventions below.
   The quickest start is a new entry in `scripts/art/generate-scenes.mjs`, then
   `node scripts/art/generate-scenes.mjs NN`.
2. **Module:** add `src/animation/scenes/NN-name.ts` exporting `{ id, prepare(svg, ctx), update(state) }`.
   `update` must be a pure function of `state` (hold progress, idle clock…) so that scrolling
   backwards plays it in reverse.
3. **Entry:** add one object to `src/content/scenes.ts`, plus bubbles in `beats.ts` if needed.

The engine discovers modules and SVGs by file name. Run `pnpm test` to confirm the contract holds.

### Scene SVG conventions

| Marker                                                                         | Meaning                                                                         |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `<g data-id="…" data-k="n">`                                                   | a **part**: builds in / comes apart from its centre; `k` = depth (back → front) |
| same `data-id` in consecutive chapters                                         | the part **stays** (or **glides** if it moved)                                  |
| `data-morph="key"`                                                             | **morphs** into the part with the same key in the next chapter                  |
| `data-static`                                                                  | excluded from build/take-apart                                                  |
| `data-anchor="…"`                                                              | bubble tail target                                                              |
| `<rect data-screen="…">`                                                       | where a screen module draws (monitor, phone, laptop)                            |
| `<rect data-link="…">`                                                         | where a real link is positioned                                                 |
| `data-year` `data-month` `data-date` `data-city` `data-odometer` (on `<text>`) | filled in by the counters                                                       |
| `class="draw"`                                                                 | stroke draws on as its part builds                                              |
| `class="idle-cloud / idle-steam / idle-blink / idle-bob / idle-twinkle"`       | ambient loops on one shared idle clock                                          |
| `class="p-wall / p-floor …"`, gradient stops `s-top / s-bot`                   | palette-driven fills (blend between chapters)                                   |

Two rules:

- **Ids:** prefix them per scene and layout, because desktop and mobile intros are both inline.
- **Transforms:** never put a `transform` attribute on an element the engine scales with CSS
  (parts, anchors, `.idle-*`). Wrap it in a plain `<g>` instead. The contract test enforces this.

`pnpm svg:optimize` runs SVGO in place with every id-, data-, class- and structure-changing
plugin disabled. It fails if anything the engine relies on would be lost.

---

## How it works

### Source layout (`frontend/src/`)

```
animation/            everything that moves
  engine/             timeline, scroll, loop, loader, counters, sound, player
  transitions/        build / glide / morph between chapters, palette blending
  scenes/             one module per chapter (NN-name.ts) + shared helpers
  screens/            what plays on in-scene monitors, phones and laptops
  bubbles/            speech / thought bubbles and the typewriter
assets/
  apps/               app logos and screenshots (the admin refers to them as asset:apps/<file>)
  lottie/             Lottie animations (<name>.json) and their motion data (<name>.motion.json)
  scenes/             chapter art: desktop/ and mobile/ SVGs
  sound/              recorded sound effects (credits in sound/CREDITS.md)
components/           Astro components (stage, links, skip dialog, SEO head…)
content/              all text, links, numbers and chapter order — edit here, not in code
lib/                  small shared helpers (math, svg, lottie rendering)
pages/                index.astro and 404.astro
styles/               tokens, palettes, global CSS
```

```
scroll ─▶ Lenis ─▶ P (0…1) ─▶ timeline ─▶ { scene, transition t, hold t, beat }
                                        │
     ┌──────────────────────────────────┼───────────────────────────────────┐
  morph.ts       palette.ts         clock.ts            scenes/*.ts        bubbles/*
  build/glide    blend CSS vars     calendar + odometer screens & props    trigger → pop → type
```

- `animation/engine/timeline.ts`: each chapter is a 1-screen **enter transition** plus a **hold**
  (`weight` screens, at least 0.6 per bubble).
- `animation/engine/loader.ts`: only the intro is inline. Other chapters are hashed, long-cached files
  under `/_astro`, lazy-loaded (previous + current + next two). Far ones are evicted.
- `animation/engine/loop.ts`: one `requestAnimationFrame` loop that pauses when the tab is hidden.
- `animation/engine/motion.ts`: with `prefers-reduced-motion` (or `?motion=reduce`) there is no Lenis
  and no idle loops, chapters crossfade, and bubbles appear fully typed.
- **Fallback:** if a scene SVG fails to load, or JS is off, the **Skip the journey** content
  (semantic HTML with everything) becomes the page.

### Accessibility and SEO

- **Decorative stage:** it is `aria-hidden`. `SceneText.astro` gives screen readers a plain
  description of every chapter, and `SkipTheDay.astro` holds all content in a focus-trapped
  dialog (Esc closes it).
- **Keyboard:** every link is reachable. Focusing a stage link brings its chapter on stage.
- **Metadata:** the static HTML contains all profile text, plus canonical, Open Graph/Twitter
  tags, JSON-LD `Person`, a sitemap and `robots.txt`.

---

## Scripts

| Script                           | Does                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------- |
| `pnpm dev` / `build` / `preview` | Astro; `build` also runs the size budgets                                    |
| `pnpm lint`                      | ESLint + Prettier check                                                      |
| `pnpm typecheck`                 | `astro check`                                                                |
| `pnpm test`                      | Vitest unit tests (timeline, counters, morph order, schema, SVG contract)    |
| `pnpm test:e2e`                  | Playwright, desktop 1440×900 + mobile 390×844, against the built site        |
| `pnpm test:visual`               | visual snapshots (off by default; add `--update-snapshots` to record)        |
| `pnpm svg:optimize`              | SVGO pass, preserving ids / data-* / classes                                 |
| `pnpm og`                        | renders `public/og.png` (1200×630) from the intro SVG                        |
| `pnpm budgets`                   | fails if JS > 60 KB gzip or any scene SVG > 120 KB gzip                      |
| `pnpm lhci`                      | Lighthouse CI (perf ≥ 90 mobile, a11y = 100, best-practices ≥ 95, SEO = 100) |

Husky + lint-staged run ESLint/Prettier and the SVG optimiser on commit.

Visual baselines are platform-specific. Record them on the CI platform (Linux) and commit
`tests/e2e/visual.spec.ts-snapshots/`.

---

## Deploy (Cloudflare Workers)

Full pipeline settings: [infra/README.md](infra/README.md).

1. Cloudflare dashboard → **Workers & Pages → Create → Import a repository**, pick this
   repository. Project name `myportfolio` (it must match `name` in `infra/cloudflare/wrangler.jsonc`).
2. Root directory `frontend`, build command `pnpm run build`, deploy command
   `npx wrangler deploy --config ../infra/cloudflare/wrangler.jsonc`. Node comes from
   `frontend/.node-version` (22) and pnpm from `packageManager`. The config serves `frontend/dist/`.
3. Build variables: `SITE_URL` = `https://sumanmaliportfolio.site` (canonical links, OG
   image URLs, sitemap; `public/robots.txt` matches) and, to build from the admin,
   `CONTENT_API_URL` = `https://admin.sumanmaliportfolio.site` (or the Cloud Run URL until
   the admin subdomain is mapped — see backend/README.md).
   Optional: `PUBLIC_GOOGLE_TAG_ID` (default: the site's GA4 stream `G-72HK8GG135`;
   a Tag Manager `GTM-…` container also works; empty turns analytics off; never loads on localhost or in tests)
   and `FEEDBACK_API_URL` if the feedback bubble should post somewhere other than
   `CONTENT_API_URL`. The bubble on the last screen (Let's connect) posts to
   `{API}/api/v1/feedback`; notes show up in the admin under **Feedback**. With neither URL
   set, sending it opens an email instead. The build adds the API's origin to the CSP.
4. Custom domain: put `sumanmaliportfolio.site` on Cloudflare DNS, then `infra/cloudflare/wrangler.jsonc`
   routes attach the apex + `www` to this Worker on deploy. Point
   `admin.sumanmaliportfolio.site` at the Cloud Run service `portfolio-admin` (domain
   mapping / CNAME), not at the Worker.
5. `public/_headers` sets the security headers (CSP, HSTS, `X-Content-Type-Options`,
   `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options`, COOP) and a one-year
   immutable cache for `/_astro/*` and `/remote/*`.
6. For the admin's Publish button: Worker → Settings → Builds → **Deploy Hooks** (branch
   `main`), and give its URL to the backend as `DEPLOY_HOOK_URL`.

CSP note: scripts are `'self'` only (no inline scripts or handlers). Styles allow
`'unsafe-inline'` for Astro's small inlined stylesheets and the `<noscript>` fallback.

## Art and licensing

All artwork is original, generic flat vector made for this site. There are no brand logos or
app icons (apps appear as initials tiles), and the Jadavpur University gate is drawn from Suman's own
reference illustration. Names appear only as text. Fonts are DM Mono and Special Elite, self-hosted
via @fontsource (SIL OFL).
