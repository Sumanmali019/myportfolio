# Portfolio admin

A small Go service that lets you edit the portfolio without touching code: profile,
companies, projects, apps (store / App Store / website links, download counts, screenshots on
the desk monitor, Play Store listing), Lottie animations, uploads, and **Publish**, which rebuilds
the site.

> **No login yet.** Every admin route goes through `httpapi.Auth`
> (`internal/transport/httpapi/middleware.go`), which currently lets everything through.
> Locally it listens on `127.0.0.1` only. Don't expose it publicly until auth is added, for
> example by verifying a Firebase ID token in that middleware and putting Cloud Run behind IAP.

## How it fits together

```
 Admin UI (embedded, /)  ──REST──►  Go API  ──►  Firestore            (content)
                                      │     ──►  Firebase Storage     (uploads)
                                      │
            Publish ──► deploy hook (Cloudflare Pages) ──► site build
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
| UI          | `web/admin`                                   | Plain HTML/CSS/JS, no build step, embedded in the binary. Each section is a schema of fields.                                                     |

## Run it locally

With Docker (no Go needed): `docker compose up --build`, then open http://localhost:8099.

With Go 1.26 installed: `make run`, then open http://localhost:8080.

On first start the store is seeded from `seed/content.json`, which holds the site's current
content (`pnpm content:export` regenerates it). Data and uploads go to `data/`, which git
ignores. Delete that folder to start over.

To build the site from the admin's content:

```sh
CONTENT_API_URL=http://localhost:8099 pnpm build
```

## Deploy (Firebase + Cloud Run + Cloudflare Pages)

1. In the Firebase console (project `portfolio-self-v1`), create the **Firestore** database
   and enable **Storage**.
2. Deploy the API:
   `gcloud run deploy portfolio-admin --source backend --region asia-south1 --set-env-vars FIREBASE_PROJECT_ID=portfolio-self-v1,FIREBASE_STORAGE_BUCKET=portfolio-self-v1.firebasestorage.app,DEPLOY_HOOK_URL=<Cloudflare Pages deploy hook>`.
   Give its service account the _Cloud Datastore User_ and _Storage Object Admin_ roles. **Add
   authentication before you make it reachable** (see above).
3. In Cloudflare Pages, create a deploy hook (project → Settings → Builds → Deploy hooks,
   branch `main`) and use it as `DEPLOY_HOOK_URL`. Set `CONTENT_API_URL=<Cloud Run URL>` in
   the Pages project's environment variables.
4. Open the admin, edit, then **Publish**. The site rebuilds with your changes in about 1–2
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
