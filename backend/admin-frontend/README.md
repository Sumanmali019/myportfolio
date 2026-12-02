# admin-frontend — the portfolio admin UI

React 19 + Vite + Tailwind v4 + [shadcn/ui](https://ui.shadcn.com). It is served by the Go API
around it ([`backend/`](..)): `npm run build` writes into `../web/admin`, which is committed and
embedded in the binary (`web/embed.go`), so `go run` needs no Node. The Docker image rebuilds it
from this folder, and CI fails if the committed build is out of date.

```sh
npm ci
npm run dev        # http://localhost:5173, API proxied to :8099 (ADMIN_API=… to change)
npm run build      # typecheck + build into ../web/admin — commit the result
npx shadcn@latest add <name>   # add a component (src/components/ui)
```

Run the API alongside it: `cd .. && docker compose up --build` (port 8099).
API, deploy and configuration: [backend/README.md](../README.md).
