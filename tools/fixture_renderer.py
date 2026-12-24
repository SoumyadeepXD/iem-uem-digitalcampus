"""Deterministic pseudo-3D perspective renderer for fixture frames and synthetic clips."""

from __future__ import annotations

import colorsys
import hashlib
import math

from PIL import Image, ImageDraw


def _path_palette(path_id: str) -> tuple[tuple[int, int, int], tuple[int, int, int], tuple[int, int, int]]:
    """Return distinct (sky/ceiling, ground/floor, accent) RGB tuples per path_id."""
    digest = hashlib.sha256(path_id.encode("utf-8")).digest()
    hue = int.from_bytes(digest[:2], "big") / 65535.0
    is_outdoor = path_id.startswith("outdoor_")
    if is_outdoor:
        sky = (115, 165, 215)
        ground = tuple(int(c * 255) for c in colorsys.hsv_to_rgb(hue, 0.25, 0.42))
    else:
        sky = tuple(int(c * 255) for c in colorsys.hsv_to_rgb(hue, 0.20, 0.28))
        ground = tuple(int(c * 255) for c in colorsys.hsv_to_rgb((hue + 0.08) % 1.0, 0.22, 0.48))
    accent = tuple(int(c * 255) for c in colorsys.hsv_to_rgb((hue + 0.45) % 1.0, 0.65, 0.85))
    return sky, ground, accent


def render_perspective_frame(
    path_id: str,
    level_id: str,
    s_m: float,
    length_m: float,
    heading: float,
    idx: int | None = None,
    width: int = 1280,
    height: int = 720,
) -> Image.Image:
    """Render a 1280x720 one-point-perspective frame with 6m landmarks."""
    sky, ground, accent = _path_palette(path_id)
    img = Image.new("RGB", (width, height), sky)
    draw = ImageDraw.Draw(img)

    # Vanishing point shifts subtly with heading so turns are visually distinct
    vp_x = int(width * 0.5 + math.sin(math.radians(heading)) * width * 0.08)
    vp_y = int(height * 0.46)

    # Ground plane
    draw.rectangle([0, vp_y, width, height], fill=ground)

    # Perspective corridor / road edges
    road_left_bot = int(width * 0.12)
    road_right_bot = int(width * 0.88)
    draw.polygon(
        [(vp_x - 20, vp_y), (vp_x + 20, vp_y), (road_right_bot, height), (road_left_bot, height)],
        fill=(max(0, ground[0] - 25), max(0, ground[1] - 25), max(0, ground[2] - 25)),
    )
    draw.line([(vp_x, vp_y), (road_left_bot, height)], fill=accent, width=3)
    draw.line([(vp_x, vp_y), (road_right_bot, height)], fill=accent, width=3)

    # Alternating filled road bands every 0.6 m for realistic optical flow / motion energy
    band_step = 0.6
    first_band = int(s_m // band_step)
    for b_idx in range(first_band, first_band + 40):
        d1 = b_idx * band_step - s_m
        d2 = (b_idx + 1) * band_step - s_m
        if d2 <= 0.4:
            continue
        d1 = max(0.4, d1)
        sc1 = min(1.0, 2.2 / d1)
        sc2 = min(1.0, 2.2 / d2)
        y1 = int(vp_y + (height - vp_y) * sc1)
        y2 = int(vp_y + (height - vp_y) * sc2)
        hw1 = int(20 + (road_right_bot - road_left_bot) * 0.5 * sc1)
        hw2 = int(20 + (road_right_bot - road_left_bot) * 0.5 * sc2)
        if b_idx % 2 == 0 and y1 > y2:
            band_col = (
                max(0, ground[0] - 45),
                max(0, ground[1] - 45),
                max(0, ground[2] - 45),
            )
            draw.polygon(
                [(vp_x - hw2, y2), (vp_x + hw2, y2), (vp_x + hw1, y1), (vp_x - hw1, y1)],
                fill=band_col,
            )

    # Center dashed guide
    for step in range(1, 20):
        d = step * 2.5 - (s_m % 2.5)
        if d <= 0.4:
            continue
        scale = min(1.0, 2.2 / d)
        y1 = int(vp_y + (height - vp_y) * scale)
        d2 = d + 1.0
        scale2 = min(1.0, 2.2 / d2)
        y2 = int(vp_y + (height - vp_y) * scale2)
        w_line = max(1, int(4 * scale))
        draw.line([(vp_x, y2), (vp_x, y1)], fill=(235, 235, 235), width=w_line)

    # Landmarks every 6 m along the path
    max_landmark = int(length_m // 6) + 2
    for l_idx in range(1, max_landmark):
        s_l = l_idx * 6.0
        delta = s_l - s_m
        if delta <= 0.5 or delta > 48.0:
            continue
        scale = min(1.2, 2.4 / delta)
        # Alternate left/right pillars or doors/trees
        side = -1 if (l_idx % 2 == 0) else 1
        base_x = int(vp_x + side * (width * 0.42) * scale)
        base_y = int(vp_y + (height - vp_y) * scale)
        obj_h = max(8, int(height * 0.45 * scale))
        obj_w = max(4, int(56 * scale))
        top_y = base_y - obj_h

        # Draw pillar/tree/door with crisp edges (good Laplacian variance for pipeline tests)
        box = [base_x - obj_w // 2, top_y, base_x + obj_w // 2, base_y]
        draw.rectangle(box, fill=accent, outline=(255, 255, 255), width=max(1, int(2 * scale)))
        # Inner stripe for texture
        if obj_w > 10:
            draw.rectangle(
                [base_x - obj_w // 4, top_y + obj_h // 5, base_x + obj_w // 4, base_y - obj_h // 5],
                fill=(30, 35, 45),
            )

    # Corner HUD overlay (path_id, idx, heading, level)
    label_idx = f"#{idx:04d}" if idx is not None else f"s={s_m:.2f}m"
    hud = f"{path_id} | {label_idx} | hdg={heading:.1f} | {level_id}"
    draw.rectangle([16, 16, 16 + len(hud) * 8 + 20, 48], fill=(15, 15, 20))
    draw.text((26, 26), hud, fill=(240, 245, 255))

    return img
