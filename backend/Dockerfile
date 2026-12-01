# Portfolio admin: a static Go binary on distroless, running as non-root.

# The admin UI (React + shadcn/ui), built into web/admin, which the binary embeds.
FROM node:22-alpine AS ui
WORKDIR /ui/admin-ui
COPY web/admin-ui/package.json web/admin-ui/package-lock.json ./
RUN npm ci
COPY web/admin-ui/ ./
RUN npm run build

FROM golang:1.26 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
COPY --from=ui /ui/admin /src/web/admin
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=build /out/api /app/api
COPY seed /app/seed
# Production defaults: Firestore + Firebase Storage, JSON logs. Cloud Run sets PORT.
ENV HOST=0.0.0.0 \
    PORT=8080 \
    STORE=firestore \
    BLOB=firebase \
    LOG_FORMAT=json \
    SEED_FILE=/app/seed/content.json
EXPOSE 8080
USER nonroot:nonroot
ENTRYPOINT ["/app/api"]
