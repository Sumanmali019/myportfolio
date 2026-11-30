# Needs Go 1.26 for run/test/build; `make docker-*` targets need only Docker.
.PHONY: run test vet fmt build seed docker-up docker-test

run: ## API + admin UI on http://localhost:8080 (local file store)
	go run ./cmd/api

test:
	go test -race -count=1 ./...

vet:
	go vet ./...

fmt:
	gofmt -w .

build:
	CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o bin/api ./cmd/api

seed: ## Re-export the site's current content into seed/content.json
	cd .. && pnpm content:export

docker-up: ## Admin on http://localhost:8099 without installing Go
	docker compose up --build

docker-test:
	docker run --rm -v "$(CURDIR):/src" -w /src golang:1.26 go test -race -count=1 ./...
