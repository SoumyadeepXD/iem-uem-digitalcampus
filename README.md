# CampusTwin

Street-view-style walkthrough and navigation for a college campus.

## Run the demo

```bash
make setup                                 # Python 3.11 venv + frontend npm install
make build                                 # Build frontend bundle into frontend/dist
ADMIN_TOKEN=devtoken docker compose up     # Serve Caddy HTTP/2 + FastAPI + built frontend
```

Or run locally without Docker:

```bash
ADMIN_TOKEN=devtoken .venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

- **Admin token:** Set `ADMIN_TOKEN` in the environment (e.g. `devtoken` in dev; required in production, admin routes return 401/disabled if unset). Enter it at `/admin` (kept in memory only).
- **Where media lives:**
  - `raw/<zone>/`: raw `.mp4` clips + `.yaml` sidecars (git-ignored)
  - `data/frames/<path_id>/v<ver>/`: exported WebP tiers (`<idx:04d>.webp` full, `_m.webp` movement, `_t.webp` thumb)
  - `data/plans/<level_id>.png` and `data/tiles/<level_id>/<z>/<x>/<y>.webp`: floor & outdoor plans
  - `data/exterior/exterior_1080.mp4` and `data/exterior/poster.jpg`: exterior 3D video & poster
  - `data/campus.db`: real campus SQLite database (`CAMPUS_DB=data/fixtures/campus.db CAMPUS_DATA_DIR=data/fixtures` for fixtures)
- **How to back up:** Click **Backup now** in the `/admin` header (or `POST /api/admin/backup`), which writes `data/backups/campus_<timestamp>.db` (retaining the newest 20) and `data/seed/campus_seed.json`. Replacing a level plan in `/admin/levels` also triggers an automatic backup first.

## Quickstart (Fixtures & Dev)

```bash
make setup      # Python 3.11 venv + frontend npm install
make fixtures   # Generate deterministic fixture campus in data/fixtures/
make seed       # Load data/fixtures/seed/campus_seed.json into data/fixtures/campus.db
ADMIN_TOKEN=devtoken make dev   # Run FastAPI (:8000) and Vite (:5173)
```

## Commands

- `make test` — run pytest (backend + pipeline) and vitest (frontend)
- `make lint` — Python `compileall` + TypeScript `tsc --noEmit`
- `make build` — build production frontend bundle in `frontend/dist`
- `make perf` — run real-DB CDP performance suite (`e2e/perf.real.spec.ts`)
- `make gen-api` — regenerate `frontend/src/api/schema.d.ts` from OpenAPI
- `.venv/bin/python -m pipeline.validate_clip raw/` — validate raw clips before onboarding
- `.venv/bin/python -m pipeline.run <clip.mp4> [--spacing 0.6] [--from distance] [--reprocess]` — process a single clip
- `.venv/bin/python -m tools.perf_check` — verify frame sizes and tier totals

## Viewer Controls

- **Walk:** `W`/`↑` forward, `S`/`↓` back, `A`/`←` and `D`/`→` turn at junctions, `T` turn around, `Space` pause/resume auto-walk
- **Lift & Stairs:** `PageUp` / `PageDown` at lift lobbies or stairs (click/tap or `Esc` skips the lift door transition); toggle optional synthesized lift arrival chime in the `?` help menu
- **Overlays:** `M` toggle map, `F` fullscreen, `?` controls & gestures help, `Esc` close sheets

See [docs/deploy.md](docs/deploy.md), [docs/capture-guide.md](docs/capture-guide.md), and [docs/admin-guide.md](docs/admin-guide.md).
