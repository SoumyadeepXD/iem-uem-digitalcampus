"""Plan image tiler for Leaflet CRS.Simple (Section 3.6)."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Callable, Optional

from PIL import Image

from pipeline.config import REPO_ROOT

Image.MAX_IMAGE_PIXELS = None
TILE_SIZE = 256
ProgressCallback = Callable[[float, str], None]


def tile_plan_image(
    plan_path: str | Path,
    level_id: str,
    data_dir: Path | None = None,
    quality: int = 85,
    on_progress: Optional[ProgressCallback] = None,
) -> int:
    """Tile a large plan image into 256x256 WebP tiles under data/tiles/<level_id>/<z>/<x>/<y>.webp.

    Returns max_zoom Z.
    """
    if data_dir is None:
        data_dir = REPO_ROOT / "data"

    img = Image.open(plan_path).convert("RGBA")
    w, h = img.size
    max_side = max(w, h)
    max_zoom = max(0, math.ceil(math.log2(max_side / TILE_SIZE)))

    tiles_root = data_dir / "tiles" / level_id
    tiles_root.mkdir(parents=True, exist_ok=True)

    for z in range(max_zoom + 1):
        scale = 2 ** (z - max_zoom)
        zw = max(1, round(w * scale))
        zh = max(1, round(h * scale))
        z_img = img if scale == 1 else img.resize((zw, zh), Image.Resampling.LANCZOS)

        nx = math.ceil(zw / TILE_SIZE)
        ny = math.ceil(zh / TILE_SIZE)

        for tx in range(nx):
            x_dir = tiles_root / str(z) / str(tx)
            x_dir.mkdir(parents=True, exist_ok=True)
            for ty in range(ny):
                left = tx * TILE_SIZE
                top = ty * TILE_SIZE
                right = min(zw, left + TILE_SIZE)
                bottom = min(zh, top + TILE_SIZE)
                crop = z_img.crop((left, top, right, bottom))

                if crop.size != (TILE_SIZE, TILE_SIZE):
                    canvas = Image.new("RGBA", (TILE_SIZE, TILE_SIZE), (0, 0, 0, 0))
                    canvas.paste(crop, (0, 0))
                    crop = canvas

                crop.save(x_dir / f"{ty}.webp", format="WEBP", quality=quality)

        if on_progress:
            on_progress((z + 1) / (max_zoom + 1), f"Tiled zoom {z}/{max_zoom}")

    return max_zoom
