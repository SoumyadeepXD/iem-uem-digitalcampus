PYTHON ?= python3.11
VENV := .venv
PY := $(VENV)/bin/python
PIP := $(VENV)/bin/pip

.PHONY: setup fixtures seed dev test lint build gen-api perf

setup:
	$(PYTHON) -m venv $(VENV)
	$(PIP) install --upgrade pip
	$(PIP) install -r requirements.txt
	cd frontend && npm install

fixtures:
	$(PY) -m tools.make_fixtures

seed:
	CAMPUS_DB=data/fixtures/campus.db CAMPUS_DATA_DIR=data/fixtures $(PY) -m backend.seed data/fixtures/seed/campus_seed.json

dev:
	@trap 'kill 0' EXIT; \
	$(PY) -m uvicorn backend.main:app --reload --port 8000 & \
	(cd frontend && npm run dev -- --port 5173) & \
	wait

test:
	$(PY) -m pytest
	cd frontend && npm test -- --run

lint:
	$(PY) -m compileall -q pipeline backend tools tests
	cd frontend && npx tsc --noEmit

build:
	cd frontend && npm run build

gen-api:
	cd frontend && npx openapi-typescript http://localhost:8000/openapi.json -o src/api/schema.d.ts

perf:
	cd frontend && npx playwright test e2e/perf.real.spec.ts
