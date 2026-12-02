# infra/ — CI/CD and cloud pipelines

```
frontend/                  Astro site            → Cloudflare Workers   (infra/cloudflare)
backend/                   Go admin API + UI     → Google Cloud Run     (infra/gcp)
  admin-frontend/          admin UI source       → built into backend/web/admin, inside the API image
.github/workflows/ci.yml         → checks all three on every push / PR; deploys the admin on main
```

GitHub Actions only reads workflows from `.github/workflows/` at the repo root, so CI stays
there; everything that deploys lives here.

## CI — `.github/workflows/ci.yml`

| Job              | Runs in                   | Does                                                                      |
| ---------------- | ------------------------- | ------------------------------------------------------------------------- |
| `frontend`       | `frontend/`               | lint, typecheck, unit tests, SVG check, build + budgets, Playwright, LHCI |
| `admin-frontend` | `backend/admin-frontend/` | typecheck, build, fail if `backend/web/admin` (committed build) is stale  |
| `backend`        | `backend/`                | `go vet`, `go test -race`, `docker build` (the image Cloud Run runs)      |

## Frontend → Cloudflare Workers — `cloudflare/wrangler.jsonc`

Workers Builds (Cloudflare dashboard → Worker `myportfolio` → Settings → Builds):

| Setting                                | Value                                                                      |
| -------------------------------------- | -------------------------------------------------------------------------- |
| Root directory                         | `frontend`                                                                 |
| Build command                          | `pnpm run build`                                                           |
| Deploy command                         | `npx wrangler deploy --config ../infra/cloudflare/wrangler.jsonc`          |
| Non-production (branch) deploy command | `npx wrangler versions upload --config ../infra/cloudflare/wrangler.jsonc` |
| Build watch paths                      | `frontend/*`, `infra/cloudflare/*`                                         |
| Variables                              | `SITE_URL`, `CONTENT_API_URL` (see the root README)                        |

The config serves `../../frontend/dist` (paths in it are relative to the config file) and
attaches the `sumanmaliportfolio.site` / `www` custom domains on deploy.

Deploy by hand: `cd frontend && pnpm build && npx wrangler deploy --config ../infra/cloudflare/wrangler.jsonc`.

## Backend → Cloud Run — `gcp/cloudbuild.yaml`

Builds `backend/Dockerfile`, pushes to Artifact Registry
(`asia-south1-docker.pkg.dev/<project>/cloud-run-source-deploy/portfolio-admin`) and deploys
the `portfolio-admin` service. Env vars and secrets already on the service are kept.

- **Automatic (on merge to `main`):** the `deploy-admin` job in `.github/workflows/ci.yml`. When
  a push to `main` changes `backend/` and the `admin-frontend` and `backend` checks pass, it
  builds the image, pushes it and deploys it to Cloud Run (env vars and secrets on the service
  are kept). One-time setup, signed in to gcloud as a project owner:
  `bash infra/gcp/setup-github-deploy.sh`, then add the two repository variables it prints
  (`GCP_WIF_PROVIDER`, `GCP_DEPLOY_SA`) in GitHub → Settings → Secrets and variables → Actions.
- **By hand, from the repo root:**
  `gcloud builds submit --config infra/gcp/cloudbuild.yaml --ignore-file infra/gcp/.gcloudignore .`
- **Or without Cloud Build config:** `gcloud run deploy portfolio-admin --source backend --region asia-south1`
  (first-time setup with env vars and secrets: see [backend/README.md](../backend/README.md)).
