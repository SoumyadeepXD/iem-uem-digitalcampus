# CampusTwin

Street-view-style walkthrough and navigation for a college campus.

## Quickstart

```bash
make setup      # Python 3.11 venv + frontend npm install
make fixtures   # Generate deterministic fixture campus in data/
make seed       # Load data/seed/campus_seed.json into data/campus.db
make dev        # Run FastAPI (:8000) and Vite (:5173)
```

For admin routes in dev:
```bash
ADMIN_TOKEN=devtoken make dev
```

## Commands

- `make test` — run pytest (backend + pipeline) and vitest (frontend)
- `make lint` — Python `compileall` + TypeScript `tsc --noEmit`
- `make build` — build production frontend bundle in `frontend/dist`
- `make gen-api` — regenerate `frontend/src/api/schema.d.ts` from OpenAPI
- `.venv/bin/python -m pipeline.validate_clip raw/` — validate raw clips before onboarding
- `.venv/bin/python -m pipeline.run <clip.mp4> [--spacing 0.6] [--reprocess]` — process a single clip
- `.venv/bin/python -m tools.perf_check` — verify frame sizes, gzip payloads, and media cache headers

## Docker Deploy

```bash
ADMIN_TOKEN=your-secret docker compose up --build
```

See [docs/deploy.md](docs/deploy.md), [docs/capture-guide.md](docs/capture-guide.md), and [docs/admin-guide.md](docs/admin-guide.md).
