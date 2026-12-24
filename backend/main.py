"""FastAPI application entrypoint (Section 7)."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse

from backend.db import get_engine, init_db
from backend.graph import rebuild_graph
from backend.routers.admin import raw_router
from backend.routers.admin import router as admin_router
from backend.routers.public import router as public_router
from pipeline.config import REPO_ROOT


def _data_dir() -> Path:
    env = os.environ.get("CAMPUSTWIN_DATA_DIR")
    return Path(env) if env else (REPO_ROOT / "data")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    engine = get_engine()
    init_db(engine)
    rebuild_graph(engine=engine)
    yield


app = FastAPI(title="CampusTwin API", version="0.1.0", lifespan=lifespan)
app.add_middleware(GZipMiddleware, minimum_size=500)
app.include_router(public_router)
app.include_router(admin_router)
app.include_router(raw_router)


@app.get("/media/{file_path:path}")
def serve_media(file_path: str):
    data_root = _data_dir().resolve()
    target = (data_root / file_path).resolve()
    if not str(target).startswith(str(data_root) + os.sep) or not target.is_file():
        raise HTTPException(status_code=404, detail="media not found")

    if file_path.startswith("frames/") or file_path.startswith("tiles/"):
        cache_control = "public, max-age=31536000, immutable"
    elif file_path.startswith("plans/"):
        cache_control = "public, max-age=3600"
    else:
        cache_control = "public, max-age=60"

    return FileResponse(target, headers={"Cache-Control": cache_control})
