# Portfolio admin

A small Go service that lets you edit the portfolio without touching code: profile,
companies, projects, apps (store / App Store / website links, download counts, screenshots on
the desk monitor, Play Store listing), Lottie animations, uploads, a **CV builder** (live PDF
preview, download, AI tailoring to a job description) and **Publish**, which rebuilds the site.

## Sign-in

One admin, email + password. Set in the environment:

| Variable              | What                                                                    |
| --------------------- | ----------------------------------------------------------------------- |
| `ADMIN_EMAIL`         | The only email that can sign in                                         |
| `ADMIN_PASSWORD_HASH` | bcrypt hash of the password: `make password` (or `go run ./cmd/passwd`) |
| `SESSION_SECRET`      | Signs the session cookie; long and random, stable across restarts       |
| `SESSION_TTL`         | How long a sign-in lasts (default `168h`)                               |

Sessions are HMAC-signed, `HttpOnly`, `SameSite=Strict` cookies (`Secure` over HTTPS), with no
server-side store, so they work across Cloud Run instances. Changing the password signs every
session out. Eight failed attempts from one address lock sign-in for 15 minutes. Without
`ADMIN_PASSWORD_HASH` nobody can sign in. The public bundle (`/api/v1/content`) and the
published CV PDF stay public: the site build reads them.

To change the password: `make password`, put the hash in `.env` (in single quotes, it contains
`$`), restart.

## CV

The CV has a **draft** (what you edit) and a **published** copy (what the site shows).

- The editor's preview is the real PDF, rendered by the server (`internal/adapter/pdf`,
  single-column and text-based so applicant tracking systems can read it, Lato font). The
  downloaded PDF and the site's `/resume.pdf` come from the same renderer.
- **Publish CV** copies the draft to the published CV and triggers the site rebuild. The build
  (`scripts/content/pull.mjs`) downloads `/api/v1/resume.pdf` over `public/resume.pdf` and the CV
  text replaces `src/content/resume.ts` in the site's CV dialog.
- **Tailor to a job**: paste a job description and OpenAI (`OPENAI_API_KEY`, `OPENAI_MODEL`,
  default `gpt-4.1`) rewrites the wording and picks what to emphasise, with a match score,
  covered/missing requirements and a list of changes. The model returns a strict JSON schema and
  the server merges it so titles, companies, dates and education always come from your CV, and
  skills it was not given are dropped. Tailored CVs are kept (download again, or make one your
  draft). Your saved CV is never changed by tailoring.

On first start the CV is seeded from `seed/content.json` (`resume`).

## How it fits together

```
 Admin UI (embedded, /)  ──REST──►  Go API  ──►  Firestore            (content)
                                      │     ──►  Firebase Storage     (uploads)
                                      │
            Publish ──► deploy hook (Cloudflare Workers) ──► site build
                                                   │ prebuild: scripts/content/pull.mjs
                                                   └─ GET /api/v1/content → src/content/remote*.json
                                                      + downloads uploads into public/remote/
                                                      + replaced Lottie → src/assets/lottie + `pnpm art`
```

The site stays a static build. The admin changes what the build reads, and
`src/content/schema.ts` still validates it, so bad content fails the build instead of reaching
the live site. Without `CONTENT_API_URL` the site builds from its own content files, exactly as
before.

## Layout (clean architecture: dependencies point inwards)

| Layer       | Package                                       | What it does                                                                                                                                      |
| ----------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain      | `internal/domain`                             | Entities and their rules (validation), errors. Imports nothing from the module.                                                                   |
| Use cases   | `internal/usecase`                            | Catalogue CRUD + ordering, profile, media, animations, content bundle, publishing. Defines its ports (`Repository[T]`, `BlobStore`, `Publisher`). |
| Adapters    | `internal/adapter/...`                        | Firestore and JSON-file repositories, Firebase Storage and local-disk blobs, deploy-hook publisher.                                               |
| Transport   | `internal/transport/httpapi`                  | REST handlers, error mapping (422 / 404 / 409), middleware (request id, logging, recover, security headers, CORS, auth seam).                     |
| Composition | `cmd/api`, `internal/config`, `internal/seed` | Reads the environment, picks adapters, seeds an empty store, serves with graceful shutdown.                                                       |
| UI          | `admin-frontend` → `web/admin`                | React + Tailwind + shadcn/ui (Vite). Built into `web/admin`, which is committed and embedded in the binary.                                       |

## Run it locally

With Docker (no Go needed): `docker compose up --build`, then open http://localhost:8099.

With Go 1.26 installed: `make run`, then open http://localhost:8080.

### Admin UI

The source is [`admin-frontend/`](admin-frontend) (React, Tailwind v4, [shadcn/ui](https://ui.shadcn.com) components
in `src/components/ui`). It only shows fields the site actually renders; fields the site
ignores (profile `status`/`now`/`writing`/`certifications`, a job's `period`/`stack`/…) are kept
on save but not edited. Animations lists only the slots a scene plays.

- `make ui-dev`: hot reload on http://localhost:5173, with the API proxied to the backend on
  :8099 (`ADMIN_API=http://localhost:8080` to change it).
- `make ui`: build into `web/admin`. Commit the result so `go run` works without Node (the
  Dockerfile rebuilds it anyway; CI fails if the committed build is out of date).
- Add a component: `cd admin-frontend && npx shadcn@latest add <name>`.

On first start the store is seeded from `seed/content.json`, which holds the site's current
content (`pnpm content:export` regenerates it). Data and uploads go to `data/`, which git
ignores. Delete that folder to start over.

To build the site from the admin's content:

```sh
cd ../frontend && CONTENT_API_URL=http://localhost:8099 pnpm build
```

## Deploy (Firebase + Cloud Run + Cloudflare Workers)

1. In the Firebase console (project `portfolio-self-v1`), create the **Firestore** database
   and enable **Storage**.
2. Deploy the API (later deploys: the Cloud Build pipeline in
   [infra/gcp/cloudbuild.yaml](../infra/gcp/cloudbuild.yaml), see [infra/README.md](../infra/README.md)):
   `gcloud run deploy portfolio-admin --source backend --region asia-south1 --set-env-vars FIREBASE_PROJECT_ID=portfolio-self-v1,FIREBASE_STORAGE_BUCKET=portfolio-self-v1.firebasestorage.app,DEPLOY_HOOK_URL=<Cloudflare Workers deploy hook>`.
   Give its service account the _Cloud Datastore User_ and _Storage Object Admin_ roles. Set the
   sign-in variables (above) and `OPENAI_API_KEY`, the secrets via Secret Manager
   (`--set-secrets ADMIN_PASSWORD_HASH=…:latest,SESSION_SECRET=…:latest,OPENAI_API_KEY=…:latest`).
3. In Cloudflare Workers, create a deploy hook (Worker → Settings → Builds → Deploy Hooks,
   branch `main`) and use it as `DEPLOY_HOOK_URL`. Set `CONTENT_API_URL` in the Worker's
   build variables to `https://admin.sumanmaliportfolio.site` (or the Cloud Run URL until
   that subdomain is live).
4. Custom domains (zone `sumanmaliportfolio.site` on Cloudflare):
   - Site: apex + `www` are Workers Custom Domains from `infra/cloudflare/wrangler.jsonc` (deploy attaches them).
   - Admin: map `admin.sumanmaliportfolio.site` to Cloud Run
     `gcloud beta run domain-mappings create --service=portfolio-admin --domain=admin.sumanmaliportfolio.site --region=asia-south1`
     then add the DNS records Google prints (usually a CNAME) in the Cloudflare DNS tab.
5. Open the admin, edit, then **Publish**. The site rebuilds with your changes in about 1–2
   minutes.

Outside Cloud Run, set `GOOGLE_APPLICATION_CREDENTIALS` to a service-account key. The browser
config (`apiKey`, `appId`…) is not used by the backend.

## API

| Method              | Path                                                 |                                                                               |
| ------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| GET                 | `/api/v1/content`                                    | Public bundle the site builds from                                            |
| GET / PUT           | `/api/v1/admin/profile`                              | The profile                                                                   |
| GET / POST          | `/api/v1/admin/{companies,projects,apps,animations}` | List / create                                                                 |
| GET / PUT / DELETE  | `/api/v1/admin/{…}/{id}`                             | Read / replace / delete                                                       |
| PUT                 | `/api/v1/admin/{…}/order`                            | Reorder: `{"ids": [...]}`                                                     |
| POST / DELETE       | `/api/v1/admin/animations/{id}/file`                 | Upload a Lottie (validated) / back to the bundled one                         |
| GET / POST / DELETE | `/api/v1/admin/media[/{id}]`                         | Uploads (png, jpg, webp, svg, gif, json, pdf; ≤ 15 MB; named by content hash) |
| GET / POST          | `/api/v1/admin/publish`                              | History / publish                                                             |
| POST / GET          | `/api/v1/auth/login`, `/logout`, `/me`               | Sign in (`{"email","password"}`) / out / who is signed in                     |
| GET / PUT           | `/api/v1/admin/resume`                               | CV draft (+ `publishedAt`, `unpublished`, `aiEnabled`) / save draft           |
| POST                | `/api/v1/admin/resume/pdf`                           | PDF of the posted CV (empty body: the draft)                                  |
| POST                | `/api/v1/admin/resume/publish`                       | Publish the draft and rebuild the site                                        |
| POST                | `/api/v1/admin/resume/tailor`                        | `{"jobDescription","title"}` → a tailored CV                                  |
| GET / DELETE        | `/api/v1/admin/resume/tailored[/{id}]`               | Tailored CVs                                                                  |
| GET                 | `/api/v1/resume.pdf`                                 | Public: the published CV                                                      |
| GET                 | `/healthz`, `/readyz`                                | Probes (`readyz` checks the database)                                         |

Errors are JSON: `{"error": "...", "fields": {"links.web": "must be an https:// URL"}}`.

## Notes

- **Animations.** An uploaded Lottie replaces a slot the scenes already play. Keep its layer
  names and timings: sounds and scene code follow them. Slots added from the admin are stored
  for scenes that haven't been written yet (they need code to be played).
- **Images bundled with the site** appear in content as `asset:apps/<file>`. The admin previews
  them from `SITE_ASSETS_DIR`, and the site build copies them into `public/remote/`.
- **JS budget.** `scripts/check-budgets.mjs` raises the client JS budget by the gzip size of the
  published monitor data. Adding apps is content, so it never fails the build. The budget
  still polices code.

Tests: `make test`, or `make docker-test` without Go. These cover the domain rules, the
catalogue use case against the file store, and the HTTP API end to end with `httptest`.
