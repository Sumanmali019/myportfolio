#!/usr/bin/env bash
# One-time setup so GitHub Actions can deploy the admin to Cloud Run on every merge to main
# (the deploy-admin job in .github/workflows/ci.yml). No keys: GitHub proves who it is with
# Workload Identity Federation, and only this repository's main branch is let in.
#
# Run once, from Git Bash or Cloud Shell, signed in to gcloud as a project owner:
#   bash infra/gcp/setup-github-deploy.sh
# Safe to run again: anything that already exists is left as it is.
set -euo pipefail

PROJECT=portfolio-self-v1
REGION=asia-south1
REPO=Sumanmali019/myportfolio        # GitHub owner/name
RUNTIME_SA=portfolio-admin@${PROJECT}.iam.gserviceaccount.com   # what the service runs as
DEPLOY_SA_NAME=github-deployer
POOL=github
PROVIDER=github

DEPLOY_SA=${DEPLOY_SA_NAME}@${PROJECT}.iam.gserviceaccount.com
NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
gcloud config set project "$PROJECT" >/dev/null

echo "→ APIs"
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com \
  artifactregistry.googleapis.com run.googleapis.com

echo "→ Service account for deploys: $DEPLOY_SA"
gcloud iam service-accounts describe "$DEPLOY_SA" >/dev/null 2>&1 ||
  gcloud iam service-accounts create "$DEPLOY_SA_NAME" --display-name="GitHub Actions deploy"

echo "→ What it may do: deploy Cloud Run, push images, run the service as its own account"
for role in roles/run.admin roles/artifactregistry.writer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$DEPLOY_SA" \
    --role="$role" --condition=None >/dev/null
done
gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" \
  --member="serviceAccount:$DEPLOY_SA" --role=roles/iam.serviceAccountUser >/dev/null

echo "→ Workload Identity pool and GitHub provider (only $REPO, branch main)"
gcloud iam workload-identity-pools describe "$POOL" --location=global >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools create "$POOL" --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers describe "$PROVIDER" --location=global \
  --workload-identity-pool="$POOL" >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" --location=global \
    --workload-identity-pool="$POOL" --display-name="GitHub Actions" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository=='${REPO}' && assertion.ref=='refs/heads/main'"

echo "→ Let that repository act as the deploy account"
gcloud iam service-accounts add-iam-policy-binding "$DEPLOY_SA" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/${NUMBER}/locations/global/workloadIdentityPools/${POOL}/attribute.repository/${REPO}" \
  >/dev/null

cat <<DONE

Done. In GitHub → ${REPO} → Settings → Secrets and variables → Actions → Variables, add:

  GCP_WIF_PROVIDER = projects/${NUMBER}/locations/global/workloadIdentityPools/${POOL}/providers/${PROVIDER}
  GCP_DEPLOY_SA    = ${DEPLOY_SA}

From then on, every merge to main that changes backend/ deploys the admin after CI passes.
DONE
