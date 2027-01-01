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

- **Walk:** `W`/`↑` forward, `S`/`↓` back, `A`/`←` and `D`/`→` turn at junctions, `T` turn around, `D` describe this view, `Space` pause/resume auto-walk
- **Lift & Stairs:** `PageUp` / `PageDown` at lift lobbies or stairs (click/tap or `Esc` skips the lift door transition); toggle optional synthesized lift arrival chime in the Accessibility panel or `?` help menu
- **Overlays:** `M` toggle map, `F` fullscreen, `?` controls & gestures help, `Esc` close sheets

## Design

Phase 15 uses a quiet architectural palette of ceramic, glass, and titanium:
- **Harbor** (`#26323C`) surfaces, **Pearl** (`#EEF1F3`) text, **Fog** (`#C9D1D8`) hairlines and secondary text, **Sage** (`#8DB7AE`) focus/route/active accent, and **Brass** (`#C9A96E`) floor numerals and lift display digits.
- Building tints **B1 Dusk** (`#7E9FC4`), **B2 Clay** (`#C4917C`), and **B3 Moss** (`#A3B18F`) are used for bands, dots, and map polygons.
- Typography: **Sora** (300/400) for display headings and **Atkinson Hyperlegible** (400/700, `tabular-nums`) for body copy and numerals.

## Accessibility

A persistent **Accessibility** button on every screen (hero top-right, map, and viewer top bar) opens a focus-trapped panel persisted in `localStorage` (`ct_a11y_v1`) and applied before first paint:
- **Text size:** Normal (`1x`), Large (`1.25x`), Extra large (`1.5x`).
- **Contrast:** Standard (frosted ceramic) or High (solid Harbor, 2 px borders, 7:1 text contrast).
- **Reduce motion:** Synced with OS `prefers-reduced-motion`; disables video autoplay, parallax, entrance animations, lift door animations, crossfades, and motion blending zoom.
- **Bigger buttons:** Raises touch targets from `48 px` to `60 px`.
- **Walking:** Hold-to-walk or Tap-to-start-and-stop, plus optional on-screen **Walk buttons** bar (Forward, Back, Turn, Left, Right).
- **Voice:** **Describe this view** (`D` key or button) and optional **Speak location changes** via `speechSynthesis`.

## Hero video

- Route `/` opens directly into the full-screen exterior video (`GET /api/exterior`) with **Enter B1**, **Enter B2 and B3**, **Map** (`/map`), and **Search** actions, plus `B1` / `B2` / `B3` chapter dots.
- Equirectangular (`2:1` or `projection: "equirect"`) videos automatically render in a raw WebGL 360 sphere viewer with drag/touch, arrow keys, and `2°/s` auto-rotate until first interaction.
- On `saveData`, slow cellular connections, or reduced motion, the poster is shown with a **Play** button; if the video is missing or fails, it falls back to `poster.jpg` or a slow Harbor CSS gradient.

See [docs/deploy.md](docs/deploy.md), [docs/capture-guide.md](docs/capture-guide.md), and [docs/admin-guide.md](docs/admin-guide.md).
