# Decisions

- Python 3.11 venv at `.venv` using `/opt/homebrew/bin/python3.11` (or `python3.11` on PATH).
- FastAPI served via `uvicorn backend.main:app` on port 8000; Vite dev server on port 5173.
- `make lint` runs `ruff` if installed or `python -m py_compile` + `tsc --noEmit` to avoid extra unrequested dependencies.
- Phase 8 calibration final thresholds: `analysis.blur_abs_min: 60.0`, `analysis.blur_rel_min: 0.35`, `analysis.motion_min: 1.5`.
- 12.1 superseded by Phase 15.
