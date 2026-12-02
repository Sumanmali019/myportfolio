# Needs Go 1.26 for run/test/build, Node 22 for ui/ui-dev; `make docker-*` targets need only Docker.
.PHONY: run test vet fmt build seed ui ui-dev password docker-up docker-test

password: ## Print a bcrypt hash for ADMIN_PASSWORD_HASH (asks for the password)
	go run ./cmd/passwd

ui: ## Build the admin UI (admin-frontend → web/admin, embedded in the binary; commit it)
	cd admin-frontend && npm ci && npm run build

ui-dev: ## Admin UI with hot reload on http://localhost:5173 (API proxied to :8099)
	cd admin-frontend && npm run dev

run: ## API + admin UI on http://localhost:8080 (local file store)
	go run ./cmd/api

test:
	go test -race -count=1 ./...

vet:
	go vet ./...

fmt:
	gofmt -w .

build: ui
	CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o bin/api ./cmd/api

seed: ## Re-export the site's current content into seed/content.json
	cd ../frontend && pnpm content:export

docker-up: ## Admin on http://localhost:8099 without installing Go
	docker compose up --build

docker-test:
	docker run --rm -v "$(CURDIR):/src" -w /src golang:1.26 go test -race -count=1 ./...
