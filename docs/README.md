# CampusTwin

See `AGENTS.md` for full specification.

## Quickstart

- `make setup` — create Python 3.11 venv and install frontend dependencies
- `make fixtures` — generate deterministic fixture campus in `data/`
- `make seed` — load `data/seed/campus_seed.json` into `data/campus.db`
- `make test` — run pytest and vitest
- `make dev` — start FastAPI (:8000) and Vite (:5173)
