"""Organise raw campus footage into CampusTwin raw/ layout (Pass 3: QA suggest, dHash match, wing check, review HTMLs)."""

from __future__ import annotations

import argparse
import csv
import hashlib
import html
import json
import os
import re
import shutil
import statistics
import subprocess
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import cv2
import numpy as np

from pipeline.analyze import analyze_clip
from pipeline.config import REPO_ROOT, load_config
from pipeline.naming import InvalidClipNameError, ParsedClipName, parse_clip_filename
from pipeline.validate_clip import validate_clip

VIDEO_EXTS = {".mp4", ".mov", ".m4v"}
HASH_CHUNK_BYTES = 8 * 1024 * 1024  # 8 MB

FLOOR_HINT_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bground\b", re.IGNORECASE), "g"),
    (re.compile(r"\b(1st|first)\b", re.IGNORECASE), "f1"),
    (re.compile(r"\b2nd\b", re.IGNORECASE), "f2"),
    (re.compile(r"\b3rd\b", re.IGNORECASE), "f3"),
    (re.compile(r"\b4th\b", re.IGNORECASE), "f4"),
    (re.compile(r"\b5th\b", re.IGNORECASE), "f5"),
    (re.compile(r"\b6th\b", re.IGNORECASE), "f6"),
]

R1_RE = re.compile(r"^B1_(?P<floor>g|f\d{1,2}|b\d)_path(?P<num>\d{2})(?P<rev>_rev)?(?:_v(?P<ver>\d+))?$")
R2_RE = re.compile(r"^B2_B3_(?P<floor>g|f[1-4])_(?P<wing>[LR])_path(?P<num>\d{1,2})$")
R3_RE = re.compile(r"^B3_(?P<floor>f[56])_(?P<wing>[LR])_path(?P<num>\d{1,2})$")
R4_RE = re.compile(
    r"^(?P<bld>B2|B3)\s+(?:LG\s+)?(?P<fdigit>\d+)\.(?P<room>\d+)(?:\s+(?P<letter>[AB])\b)?\s+(?P<text>.+)$"
)
R4_FLOOR_MAP = {"0": "g", "1": "f1", "2": "f2", "3": "f3", "4": "f4"}


@dataclass
class RoomMeta:
    bld: str
    fdigit: str
    floor_code: str
    room_num: int
    letter: str
    free_text: str
    room_code: str
    clean_key: str


@dataclass
class QualityMetrics:
    median_blur: float
    bad_blur_pct: float
    bad_exposure_pct: float
    stationary_pct: float
    quality: float


@dataclass
class VideoItem:
    source: Path
    batch_folder: str
    floor_folder: str
    size: int
    mtime: str
    duration: Optional[float] = None
    creation_time: Optional[str] = None
    resolution: str = ""
    rotation: int = 0
    fps: Optional[float] = None
    codec: str = ""
    probe_error: str = ""
    sha256_8mb: str = ""

    rule_id: str = ""
    wing: str = ""
    target_filename: str = ""
    parsed: Optional[ParsedClipName] = None
    room_meta: Optional[RoomMeta] = None
    reason: str = ""
    folder_hint: str = ""
    warnings: list[str] = field(default_factory=list)
    action: str = "needs_naming"
    target: Optional[Path] = None
    keep: str = ""
    confidence: str = ""
    probable_original_of: str = ""
    metrics: Optional[QualityMetrics] = None


def _sha256_first_8mb(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        h.update(f.read(HASH_CHUNK_BYTES))
    return h.hexdigest()


def _probe_file(path: Path) -> tuple[Optional[float], Optional[str], str, int, Optional[float], str, str]:
    cmd = [
        "ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", str(path),
    ]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, check=True)
        info = json.loads(res.stdout)
        vstream = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), None)
        if vstream is None:
            return None, None, "", 0, None, "", "no video stream"

        w = int(vstream.get("width", 0))
        h = int(vstream.get("height", 0))
        rot = 0
        tags = vstream.get("tags") or {}
        fmt_tags = (info.get("format") or {}).get("tags") or {}
        creation_time = tags.get("creation_time") or fmt_tags.get("creation_time")
        if "rotate" in tags:
            try:
                rot = int(tags["rotate"])
            except (TypeError, ValueError):
                rot = 0
        for sd in vstream.get("side_data_list", []):
            if "rotation" in sd:
                try:
                    rot = int(sd["rotation"])
                except (TypeError, ValueError):
                    pass

        fps_str = vstream.get("avg_frame_rate") or vstream.get("r_frame_rate") or "0/1"
        num, _, den = fps_str.partition("/")
        fps = round(float(num) / float(den), 2) if den and float(den) != 0 else None
        dur_raw = vstream.get("duration") or info.get("format", {}).get("duration")
        dur = round(float(dur_raw), 2) if dur_raw is not None else None
        codec = str(vstream.get("codec_name", ""))
        return dur, creation_time, f"{w}x{h}", rot, fps, codec, ""
    except Exception as exc:
        return None, None, "", 0, None, "", str(exc)


def _extract_folder_hint(floor_folder: str) -> tuple[Optional[list[str]], Optional[str]]:
    norm = re.sub(r"\s+", " ", floor_folder.strip())
    low = norm.lower()

    expected_zones: Optional[list[str]] = None
    if low.startswith("b3 b2"):
        expected_zones = ["block23", "block2", "block3"]
    elif low.startswith("b1"):
        expected_zones = ["block1"]
    elif low.startswith("b3"):
        expected_zones = ["block3"]
    elif low.startswith("b2"):
        expected_zones = ["block2"]

    expected_floor: Optional[str] = None
    for pat, code in FLOOR_HINT_PATTERNS:
        if pat.search(norm):
            expected_floor = code
            break
    return expected_zones, expected_floor


def _nearest_wing_folder(source_path: Path) -> Optional[str]:
    for part in reversed(source_path.parent.parts):
        low = part.strip().lower()
        if low.startswith("left") or low.startswith("right"):
            return part
    return None


def _load_frozen_r4_map(rename_map_csv: Path) -> dict[str, str]:
    frozen: dict[str, str] = {}
    if not rename_map_csv.exists():
        return frozen
    with rename_map_csv.open("r", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row.get("rule_id") == "R4" and row.get("clean_key") and row.get("target_name"):
                frozen[row["clean_key"]] = row["target_name"]
    return frozen


def _sidecar_content(item: VideoItem) -> str:
    assert item.parsed is not None
    p = item.parsed
    if item.room_meta is not None:
        rm = item.room_meta
        title_text = rm.free_text.strip().title()
        place_name = f"{rm.bld} {rm.room_code} {title_text}"
        aliases = json.dumps([rm.room_code, title_text])
        return (
            "start_label: Corridor door # VERIFY\n"
            f"end_label: {title_text} # VERIFY\n"
            "place:\n"
            f"  name: {json.dumps(place_name)}\n"
            f"  aliases: {aliases}\n"
            "  at: end\n"
        )
    if p.zone in ("block23", "block3") and p.num == "01" and not p.is_reverse:
        return (
            "start_label: Lift lobby # VERIFY\n"
            "end_label: Left wing end # VERIFY\n"
            "junctions: # VERIFY\n"
            "  - time_sec: 0 # VERIFY\n"
            f"    links_to: {p.zone}_{p.floor_code}_path11 # VERIFY\n"
        )
    if p.zone in ("block23", "block3") and p.num == "11" and not p.is_reverse:
        return (
            "start_label: Lift lobby # VERIFY\n"
            "end_label: Right wing end # VERIFY\n"
        )
    return "start_label: TODO # VERIFY\nend_label: TODO # VERIFY\n"


def _supports_apfs_clone() -> bool:
    return sys.platform == "darwin"


def _copy_or_clone(src: Path, dst: Path) -> str:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if _supports_apfs_clone():
        res = subprocess.run(["cp", "-c", str(src), str(dst)], capture_output=True)
        if res.returncode == 0:
            return "clone"
    shutil.copy2(src, dst)
    return "copy"


def _dhash_64(bgr: np.ndarray) -> int:
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    small = cv2.resize(gray, (9, 8), interpolation=cv2.INTER_AREA)
    diff = small[:, 1:] > small[:, :-1]
    val = 0
    for bit in diff.flatten():
        val = (val << 1) | int(bit)
    return val


def _sample_dhashes(video_path: Path, interval_sec: float) -> list[int]:
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return []
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    step = max(1, int(round(fps * interval_sec)))
    hashes: list[int] = []
    idx = 0
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if idx % step == 0:
                hashes.append(_dhash_64(frame))
            idx += 1
    finally:
        cap.release()
    return hashes


def _extract_thumbnails(video_path: Path, out_dir: Path, count: int, prefix: str) -> list[str]:
    out_dir.mkdir(parents=True, exist_ok=True)
    expected = [out_dir / f"{prefix}_{i}.jpg" for i in range(count)]
    if all(p.exists() for p in expected):
        return [f"thumbs/{p.name}" for p in expected]

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return []
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
    indices = [min(total - 1, int(round(i * (total - 1) / max(1, count - 1)))) for i in range(count)]
    rels: list[str] = []
    try:
        for i, fidx in enumerate(indices):
            cap.set(cv2.CAP_PROP_POS_FRAMES, fidx)
            ok, frame = cap.read()
            if not ok:
                continue
            h, w = frame.shape[:2]
            tw = 240
            th = max(1, round(h * (tw / w)))
            thumb = cv2.resize(frame, (tw, th), interpolation=cv2.INTER_AREA)
            cv2.imwrite(str(expected[i]), thumb, [cv2.IMWRITE_JPEG_QUALITY, 75])
            rels.append(f"thumbs/{expected[i].name}")
    finally:
        cap.release()
    return rels


def _analyze_candidate(item: VideoItem, cfg: dict[str, Any], work_root: Path) -> QualityMetrics:
    key = hashlib.sha256(str(item.source).encode("utf-8")).hexdigest()[:12]
    res = analyze_clip(
        item.source,
        path_id=f"review_{key}",
        cfg=cfg,
        data_dir=work_root,
        allow_low_res=True,
    )
    samples = res.get("samples", [])
    if not samples:
        return QualityMetrics(0.0, 1.0, 1.0, 1.0, -1.3)

    acfg = cfg["analysis"]
    blur_min = float(acfg["blur_abs_min"])
    b_min = float(acfg["brightness_min"])
    b_max = float(acfg["brightness_max"])
    m_min = float(acfg["motion_min"])

    blurs = [float(s["blur"]) for s in samples]
    med_blur = statistics.median(blurs)
    bad_blur = sum(1 for b in blurs if b < blur_min) / len(samples)
    bad_exp = sum(1 for s in samples if not (b_min <= float(s["brightness"]) <= b_max)) / len(samples)
    if len(samples) > 1:
        stat_pct = sum(1 for s in samples[1:] if float(s["motion"]) < m_min) / (len(samples) - 1)
    else:
        stat_pct = 0.0

    return QualityMetrics(
        median_blur=round(med_blur, 2),
        bad_blur_pct=round(bad_blur, 4),
        bad_exposure_pct=round(bad_exp, 4),
        stationary_pct=round(stat_pct, 4),
        quality=0.0,
    )


def scan_and_plan(source_dir: Path, repo_dir: Path) -> tuple[list[VideoItem], dict[str, Any]]:
    raw_dir = repo_dir / "raw"
    cfg = load_config()
    rename_map_csv = raw_dir / "rename_map.csv"
    frozen_r4 = _load_frozen_r4_map(rename_map_csv)

    items: list[VideoItem] = []
    r4_rooms_by_floor: dict[str, dict[str, RoomMeta]] = defaultdict(dict)

    for root, dirs, files in os.walk(source_dir):
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        for fname in sorted(files):
            if fname.startswith("."):
                continue
            fpath = Path(root) / fname
            if fpath.suffix.lower() not in VIDEO_EXTS:
                continue

            rel = fpath.relative_to(source_dir)
            parts = rel.parts
            batch_folder = parts[0] if len(parts) >= 2 else ""
            floor_folder = parts[1] if len(parts) >= 3 else ""

            st = fpath.stat()
            mtime = datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat(timespec="seconds")
            dur, ctime, res_str, rot, fps, codec, probe_err = _probe_file(fpath)

            item = VideoItem(
                source=fpath,
                batch_folder=batch_folder,
                floor_folder=floor_folder,
                size=st.st_size,
                mtime=mtime,
                duration=dur,
                creation_time=ctime,
                resolution=res_str,
                rotation=rot,
                fps=fps,
                codec=codec,
                probe_error=probe_err,
            )
            if probe_err:
                item.warnings.append(f"ffprobe: {probe_err}")

            exp_zones, exp_floor = _extract_folder_hint(floor_folder)
            hint_parts = []
            if exp_zones:
                hint_parts.append(f"zone={'|'.join(exp_zones)}")
            if exp_floor:
                hint_parts.append(f"floor={exp_floor}")
            item.folder_hint = ", ".join(hint_parts)

            stem = fpath.stem
            m1 = R1_RE.match(stem)
            m2 = R2_RE.match(stem)
            m3 = R3_RE.match(stem)
            clean_stem = re.sub(r"\(\d+\)$", "", stem).strip()
            m4 = R4_RE.match(clean_stem)

            if m1:
                item.rule_id = "R1"
                rev = m1.group("rev") or ""
                ver = f"_v{m1.group('ver')}" if m1.group("ver") else ""
                item.target_filename = f"block1_{m1.group('floor')}_path{m1.group('num')}{rev}{ver}.mp4"
                item.parsed = parse_clip_filename(item.target_filename)
            elif m2:
                n_val = int(m2.group("num"))
                item.rule_id = "R2"
                item.wing = m2.group("wing")
                if n_val > 9:
                    item.action = "invalid"
                    item.reason = f"R2 error: path number {n_val} > 9"
                else:
                    nn = n_val if item.wing == "L" else 10 + n_val
                    item.target_filename = f"block23_{m2.group('floor')}_path{nn:02d}.mp4"
                    item.parsed = parse_clip_filename(item.target_filename)
            elif m3:
                n_val = int(m3.group("num"))
                wfolder = _nearest_wing_folder(fpath)
                if m3.group("floor") == "f6" and m3.group("wing") == "R" and wfolder and wfolder.strip().lower().startswith("left"):
                    item.rule_id = "R6"
                    item.wing = "L"
                    nn = n_val
                    item.target_filename = f"block3_f6_path{nn:02d}.mp4"
                    item.parsed = parse_clip_filename(item.target_filename)
                    item.reason = f"wing-folder override ({wfolder})"
                else:
                    item.rule_id = "R3"
                    item.wing = m3.group("wing")
                    if n_val > 9:
                        item.action = "invalid"
                        item.reason = f"R3 error: path number {n_val} > 9"
                    else:
                        nn = n_val if item.wing == "L" else 10 + n_val
                        item.target_filename = f"block3_{m3.group('floor')}_path{nn:02d}.mp4"
                        item.parsed = parse_clip_filename(item.target_filename)
            elif m4:
                fdigit = m4.group("fdigit")
                item.rule_id = "R4"
                if fdigit not in R4_FLOOR_MAP:
                    item.action = "invalid"
                    item.reason = f"R4 error: unsupported floor digit '{fdigit}'"
                else:
                    fl_code = R4_FLOOR_MAP[fdigit]
                    bld = m4.group("bld")
                    room_num = int(m4.group("room"))
                    letter = m4.group("letter") or ""
                    free_text = m4.group("text").strip()
                    room_code = f"{fdigit}.{room_num}" + (f" {letter}" if letter else "")
                    clean_key = f"{fl_code}|{bld}|{room_num}|{letter}|{free_text.lower()}"
                    rm = RoomMeta(bld, fdigit, fl_code, room_num, letter, free_text, room_code, clean_key)
                    item.room_meta = rm
                    r4_rooms_by_floor[fl_code][clean_key] = rm
            else:
                try:
                    parsed = parse_clip_filename(f"{stem}.mp4")
                    item.rule_id = "VALID"
                    item.target_filename = f"{stem}.mp4"
                    item.parsed = parsed
                except InvalidClipNameError:
                    item.rule_id = "R5"
                    item.action = "needs_naming"
                    item.reason = "unmatched filename -> NEEDS_NAMING.csv"

            items.append(item)

    # Assign R4 NN
    r4_assigned: dict[str, str] = dict(frozen_r4)
    for fl_code, rooms_dict in sorted(r4_rooms_by_floor.items()):
        used_nns: set[int] = set()
        for ck, tname in r4_assigned.items():
            if ck.startswith(f"{fl_code}|"):
                m_nn = re.search(r"_path(\d{2})\.mp4$", tname)
                if m_nn:
                    used_nns.add(int(m_nn.group(1)))
        next_nn = max([20, *used_nns]) + 1
        for rm in sorted(rooms_dict.values(), key=lambda r: (r.room_num, r.letter, r.bld, r.free_text.lower())):
            if rm.clean_key not in r4_assigned:
                while next_nn in used_nns:
                    next_nn += 1
                r4_assigned[rm.clean_key] = f"block23_{fl_code}_path{next_nn:02d}.mp4"
                used_nns.add(next_nn)
                next_nn += 1

    # Populate parsed, folder-hint check, and D. Wing check
    wing_warnings: list[str] = []
    for it in items:
        if it.rule_id == "R4" and it.room_meta is not None and it.action != "invalid":
            tname = r4_assigned[it.room_meta.clean_key]
            it.target_filename = tname
            it.parsed = parse_clip_filename(tname)

        if it.parsed is not None:
            exp_zones, exp_floor = _extract_folder_hint(it.floor_folder)
            if exp_zones and it.parsed.zone not in exp_zones:
                it.warnings.append(f"zone '{it.parsed.zone}' disagrees with folder hint '{'/'.join(exp_zones)}'")
            if exp_floor and it.parsed.floor_code != exp_floor:
                it.warnings.append(f"floor '{it.parsed.floor_code}' disagrees with folder hint '{exp_floor}'")

        if it.wing in ("L", "R"):
            wfolder = _nearest_wing_folder(it.source)
            if wfolder:
                low_wf = wfolder.strip().lower()
                if (it.wing == "L" and low_wf.startswith("right")) or (it.wing == "R" and low_wf.startswith("left")):
                    msg = f"wing '{it.wing}' disagrees with folder '{wfolder}'"
                    it.warnings.append(msg)
                    wing_warnings.append(f"`{it.source.name}` (`{it.batch_folder}/{it.floor_folder}/{wfolder}`): {msg}")

    # Group by path_id for duplicate / conflict detection
    groups: dict[str, list[VideoItem]] = defaultdict(list)
    for it in items:
        if it.parsed is not None and it.action != "invalid":
            groups[it.parsed.path_id.lower()].append(it)

    conflicts_info: dict[str, list[VideoItem]] = {}
    f6_path12_items: list[VideoItem] = []
    default_copy_action = "clone" if _supports_apfs_clone() else "copy"
    work_root = repo_dir / "data"

    for pid_key, grp in groups.items():
        for it in grp:
            it.sha256_8mb = _sha256_first_8mb(it.source)
            assert it.parsed is not None
            it.target = raw_dir / it.parsed.zone / it.target_filename

        def _place_action(x: VideoItem) -> str:
            if x.target and x.target.exists():
                return "skip"
            return "remux" if x.source.suffix.lower() != ".mp4" else default_copy_action

        if len(grp) == 1:
            it = grp[0]
            it.action = _place_action(it)
            if it.action == "skip":
                it.reason = "target already exists"
            continue

        sigs = {(it.size, it.duration, it.sha256_8mb) for it in grp}
        if len(sigs) == 1:
            first = grp[0]
            first.action = _place_action(first)
            for dup in grp[1:]:
                dup.action = "duplicate"
                dup.reason = f"identical to {first.source}"
            continue

        # Conflict!
        if pid_key == "block3_f6_path12":
            for it in grp:
                it.action = "conflict"
                it.keep = ""
                it.confidence = "manual"
                it.reason = "excluded from auto-suggest (wing mismatch)"
                it.metrics = _analyze_candidate(it, cfg, work_root)
            f6_path12_items = grp
            continue

        # B. Analyze and auto-suggest
        for it in grp:
            it.action = "conflict"
            it.metrics = _analyze_candidate(it, cfg, work_root)

        max_med = max(it.metrics.median_blur for it in grp if it.metrics) or 1.0
        for it in grp:
            m = it.metrics
            assert m is not None
            m.quality = round(
                (m.median_blur / max_med)
                - 0.5 * m.bad_blur_pct
                - 0.5 * m.bad_exposure_pct
                - 0.3 * m.stationary_pct,
                4,
            )

        ranked = sorted(grp, key=lambda x: (x.metrics.quality if x.metrics else -999.0), reverse=True)
        q1 = ranked[0].metrics.quality if ranked[0].metrics else 0.0
        q2 = ranked[1].metrics.quality if ranked[1].metrics else 0.0
        is_close = abs(q1 - q2) <= 0.10 * max(abs(q1), 1e-6)
        conf = "close" if is_close else "clear"
        winner = max(ranked[:2], key=lambda x: x.duration or 0.0) if is_close else ranked[0]

        for it in grp:
            it.confidence = conf
            it.keep = "yes" if it is winner else ""
            it.reason = f"conflict ({conf}; suggested={winner.source.name})"

        conflicts_info[pid_key] = grp

    # C. Visual dHash matching for NEEDS_NAMING against placed clips of same floor
    placed_by_floor: dict[str, list[VideoItem]] = defaultdict(list)
    for it in items:
        if it.parsed is not None and it.action in ("clone", "copy", "skip"):
            placed_by_floor[it.parsed.floor_code].append(it)

    placed_hashes_cache: dict[Path, list[int]] = {}
    for it in items:
        if it.action != "needs_naming":
            continue
        _, exp_floor = _extract_folder_hint(it.floor_folder)
        if not exp_floor or exp_floor not in placed_by_floor:
            continue
        cand_hashes = _sample_dhashes(it.source, 0.5)
        if not cand_hashes:
            continue

        for p_item in placed_by_floor[exp_floor]:
            src_or_target = p_item.target if (p_item.target and p_item.target.exists()) else p_item.source
            if src_or_target not in placed_hashes_cache:
                placed_hashes_cache[src_or_target] = _sample_dhashes(src_or_target, 1.0)
            p_hashes = placed_hashes_cache[src_or_target]
            if not p_hashes:
                continue

            matched_cnt = sum(
                1 for ph in p_hashes if any((ph ^ ch).bit_count() <= 8 for ch in cand_hashes)
            )
            if matched_cnt / len(p_hashes) >= 0.60:
                it.probable_original_of = p_item.target_filename
                it.action = "skip"
                it.reason = f"probable_original_of={p_item.target_filename}"
                break

    return items, {
        "conflicts": conflicts_info,
        "f6_path12": f6_path12_items,
        "wing_warnings": wing_warnings,
    }


def _render_review_htmls(items: list[VideoItem], meta: dict[str, Any], repo_dir: Path) -> None:
    review_dir = repo_dir / "raw" / "review"
    thumbs_dir = review_dir / "thumbs"
    thumbs_dir.mkdir(parents=True, exist_ok=True)

    # 1. conflicts.html (close groups first)
    conflicts: dict[str, list[VideoItem]] = meta["conflicts"]
    ordered_conflicts = sorted(
        conflicts.items(),
        key=lambda kv: (0 if kv[1][0].confidence == "close" else 1, kv[0]),
    )
    c_sections: list[str] = []
    for pid, grp in ordered_conflicts:
        conf = grp[0].confidence
        rows: list[str] = []
        for idx, it in enumerate(grp):
            key = hashlib.sha256(str(it.source).encode("utf-8")).hexdigest()[:10]
            t_paths = _extract_thumbnails(it.source, thumbs_dir, 6, f"c_{pid}_{key}")
            imgs_html = "".join(f'<img src="{html.escape(tp)}" style="height:90px;border-radius:4px;" />' for tp in t_paths)
            m = it.metrics
            badge = '<span style="background:#16a34a;color:#fff;padding:2px 6px;border-radius:4px;font-size:11px;">SUGGESTED KEEP</span>' if it.keep else ""
            rel_link = os.path.relpath(it.source, review_dir)
            m_str = (
                f"quality=<b>{m.quality:.3f}</b> | med_blur={m.median_blur:.1f} | "
                f"bad_blur={m.bad_blur_pct*100:.1f}% | bad_exp={m.bad_exposure_pct*100:.1f}% | "
                f"stat={m.stationary_pct*100:.1f}%"
                if m
                else ""
            )
            rows.append(
                f'<div style="border:1px solid #333;padding:10px;margin:8px 0;border-radius:8px;background:#18181b;">'
                f'<div>{badge} <a href="{html.escape(rel_link)}" style="color:#38bdf8;">{html.escape(it.source.name)}</a> '
                f'({html.escape(it.batch_folder)} · {it.duration}s · {it.resolution})</div>'
                f'<div style="font-size:12px;color:#a1a1aa;margin:4px 0;">{m_str}</div>'
                f'<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">{imgs_html}</div>'
                f"</div>"
            )
        c_sections.append(
            f'<h2>{html.escape(pid)} <span style="font-size:13px;color:{"#f59e0b" if conf=="close" else "#22c55e"};">[{conf}]</span></h2>'
            + "".join(rows)
        )

    (review_dir / "conflicts.html").write_text(
        "<!doctype html><html><head><meta charset='utf-8'><title>Conflicts Review</title></head>"
        "<body style='background:#09090b;color:#f4f4f5;font-family:system-ui;padding:20px;'>"
        f"<h1>Conflicts Review ({len(ordered_conflicts)} groups)</h1>"
        + "".join(c_sections)
        + "</body></html>",
        encoding="utf-8",
    )

    # 2. f6_path12.html
    f6_items: list[VideoItem] = meta["f6_path12"]
    f6_rows: list[str] = []
    for it in f6_items:
        key = hashlib.sha256(str(it.source).encode("utf-8")).hexdigest()[:10]
        t_paths = _extract_thumbnails(it.source, thumbs_dir, 6, f"f6_{key}")
        imgs_html = "".join(f'<img src="{html.escape(tp)}" style="height:100px;border-radius:4px;" />' for tp in t_paths)
        rel_link = os.path.relpath(it.source, review_dir)
        w_str = "; ".join(it.warnings)
        f6_rows.append(
            f'<div style="border:1px solid #333;padding:12px;margin:10px 0;border-radius:8px;background:#18181b;">'
            f'<div><a href="{html.escape(rel_link)}" style="color:#38bdf8;">{html.escape(str(it.source))}</a></div>'
            f'<div style="font-size:12px;color:#fbbf24;margin:4px 0;">dur={it.duration}s · {it.resolution} · {html.escape(w_str)}</div>'
            f'<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">{imgs_html}</div>'
            f"</div>"
        )
    (review_dir / "f6_path12.html").write_text(
        "<!doctype html><html><head><meta charset='utf-8'><title>f6_path12 Review</title></head>"
        "<body style='background:#09090b;color:#f4f4f5;font-family:system-ui;padding:20px;'>"
        "<h1>block3_f6_path12 Wing Mismatch Review</h1>"
        + "".join(f6_rows)
        + "</body></html>",
        encoding="utf-8",
    )

    # 3. needs_naming.html grouped by floor_folder
    needs = [it for it in items if it.action == "needs_naming"]
    by_folder: dict[str, list[VideoItem]] = defaultdict(list)
    for it in needs:
        by_folder[it.floor_folder or "unknown"].append(it)
    n_sections: list[str] = []
    for folder, grp in sorted(by_folder.items()):
        rows = []
        for it in grp:
            key = hashlib.sha256(str(it.source).encode("utf-8")).hexdigest()[:10]
            t_paths = _extract_thumbnails(it.source, thumbs_dir, 3, f"nn_{key}")
            imgs_html = "".join(f'<img src="{html.escape(tp)}" style="height:100px;border-radius:4px;" />' for tp in t_paths)
            rel_link = os.path.relpath(it.source, review_dir)
            rows.append(
                f'<div style="border:1px solid #333;padding:10px;margin:8px 0;border-radius:8px;background:#18181b;">'
                f'<div><a href="{html.escape(rel_link)}" style="color:#38bdf8;">{html.escape(it.source.name)}</a> '
                f'({html.escape(it.batch_folder)} · dur={it.duration}s · {it.resolution} · created={html.escape(it.creation_time or "n/a")})</div>'
                f'<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">{imgs_html}</div>'
                f"</div>"
            )
        n_sections.append(f"<h2>{html.escape(folder)}</h2>" + "".join(rows))

    (review_dir / "needs_naming.html").write_text(
        "<!doctype html><html><head><meta charset='utf-8'><title>Needs Naming Review</title></head>"
        "<body style='background:#09090b;color:#f4f4f5;font-family:system-ui;padding:20px;'>"
        f"<h1>Unmatched Clips ({len(needs)})</h1>"
        + "".join(n_sections)
        + "</body></html>",
        encoding="utf-8",
    )


def _completeness_report(items: list[VideoItem]) -> list[str]:
    lines: list[str] = []
    by_zone_floor: dict[tuple[str, str], dict[int, VideoItem]] = defaultdict(dict)
    for it in items:
        if it.parsed is not None and it.action != "invalid":
            by_zone_floor[(it.parsed.zone, it.parsed.floor_code)][int(it.parsed.num)] = it

    lines.append("### block1")
    for fl in ("g", "f1", "f2", "f3", "f4"):
        nums = sorted(by_zone_floor.get(("block1", fl), {}).keys())
        lines.append(f"- `block1_{fl}`: {', '.join(f'path{n:02d}' for n in nums) if nums else 'MISSING'}")

    lines.append("\n### block23 (L=01-09, R=11-19, rooms=21+)")
    for fl in ("g", "f1", "f2", "f3", "f4"):
        fmap = by_zone_floor.get(("block23", fl), {})
        l_paths = [f"path{n:02d}" for n in sorted(fmap) if 1 <= n <= 9]
        r_paths = [f"path{n:02d}" for n in sorted(fmap) if 11 <= n <= 19]
        rooms = [
            f"path{n:02d} ({fmap[n].room_meta.room_code} {fmap[n].room_meta.free_text})"
            if fmap[n].room_meta
            else f"path{n:02d}"
            for n in sorted(fmap)
            if n >= 21
        ]
        miss = []
        if "path01" not in l_paths:
            miss.append("L path01")
        if "path11" not in r_paths:
            miss.append("R path11")
        miss_str = f" | MISSING: {', '.join(miss)}" if miss else " | L/R OK"
        lines.append(
            f"- `block23_{fl}`: L=[{', '.join(l_paths) or 'none'}], R=[{', '.join(r_paths) or 'none'}], "
            f"rooms({len(rooms)})=[{', '.join(rooms) if rooms else 'none'}]{miss_str}"
        )

    lines.append("\n### block3 (f5, f6 terrace floors)")
    for fl in ("f5", "f6"):
        fmap = by_zone_floor.get(("block3", fl), {})
        l_paths = [f"path{n:02d}" for n in sorted(fmap) if 1 <= n <= 9]
        r_paths = [f"path{n:02d}" for n in sorted(fmap) if 11 <= n <= 19]
        miss = []
        if "path01" not in l_paths:
            miss.append("L path01")
        if "path11" not in r_paths:
            miss.append("R path11")
        miss_str = f" | VERIFY: {', '.join(miss)}" if miss else " | OK"
        lines.append(f"- `block3_{fl}`: L=[{', '.join(l_paths) or 'none'}], R=[{', '.join(r_paths) or 'none'}]{miss_str}")

    lines.append("\n### outdoor_na")
    out_nums = sorted(by_zone_floor.get(("outdoor", "na"), {}).keys())
    lines.append(f"- `outdoor_na`: {', '.join(f'path{n:02d}' for n in out_nums) if out_nums else 'MISSING (no outdoor_na_pathNN clips)'}")
    return lines


def write_deliverables(
    items: list[VideoItem],
    meta: dict[str, Any],
    repo_dir: Path,
    mode: str,
) -> tuple[Path, Path, Path, Path]:
    raw_dir = repo_dir / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    plan_csv = raw_dir / "organize_plan.csv"
    rename_csv = raw_dir / "rename_map.csv"
    needs_csv = raw_dir / "NEEDS_NAMING.csv"
    report_md = raw_dir / "ORGANIZE_REPORT.md"

    with plan_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow([
            "source", "target", "action", "reason", "path_id", "level_id",
            "size", "duration", "resolution", "folder_hint", "warnings", "keep", "confidence",
        ])
        for it in items:
            w.writerow([
                str(it.source),
                str(it.target) if it.target else "",
                it.action,
                it.reason,
                it.parsed.path_id if it.parsed else "",
                it.parsed.level_id if it.parsed else "",
                it.size,
                it.duration if it.duration is not None else "",
                it.resolution,
                it.folder_hint,
                "; ".join(it.warnings),
                it.keep,
                it.confidence,
            ])

    with rename_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["source", "rule_id", "original_name", "target_name", "clean_key", "action", "warnings"])
        for it in items:
            if it.rule_id in ("R1", "R2", "R3", "R4", "R6"):
                w.writerow([
                    str(it.source),
                    it.rule_id,
                    it.source.name,
                    it.target_filename,
                    it.room_meta.clean_key if it.room_meta else "",
                    it.action,
                    "; ".join(it.warnings),
                ])

    needs_items = [it for it in items if it.action == "needs_naming"]
    with needs_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["source", "batch_folder", "duration", "creation_time", "resolution", "target_name"])
        for it in needs_items:
            w.writerow([
                str(it.source),
                it.batch_folder,
                it.duration if it.duration is not None else "",
                it.creation_time or "",
                it.resolution,
                "",
            ])

    _render_review_htmls(items, meta, repo_dir)

    action_counts: dict[str, int] = defaultdict(int)
    for it in items:
        action_counts[it.action] += 1

    conflicts: dict[str, list[VideoItem]] = meta["conflicts"]
    close_cnt = sum(1 for grp in conflicts.values() if grp[0].confidence == "close")
    clear_cnt = sum(1 for grp in conflicts.values() if grp[0].confidence == "clear")
    img_matched = [it for it in items if it.probable_original_of]
    wing_warnings: list[str] = meta["wing_warnings"]

    lines: list[str] = [
        f"# Footage Organize Report — Pass 3 ({mode})",
        "",
        f"Total video files scanned: **{len(items)}**",
        "",
        "## Action Summary",
    ]
    for act in sorted(action_counts):
        lines.append(f"- `{act}`: {action_counts[act]}")

    lines.append(f"\n## Conflicts Auto-Suggestion ({len(conflicts)} groups: {close_cnt} close, {clear_cnt} clear; `block3_f6_path12` excluded)")
    lines.append("- Review HTML: `raw/review/conflicts.html`")
    lines.append("- Wing mismatch HTML: `raw/review/f6_path12.html`")
    for pid, grp in sorted(conflicts.items(), key=lambda kv: (0 if kv[1][0].confidence == "close" else 1, kv[0])):
        winner = next((x for x in grp if x.keep), None)
        lines.append(f"- `{pid}` [{grp[0].confidence}]: suggest **{winner.source.name if winner else 'none'}** ({winner.duration if winner else ''}s)")

    lines.append(f"\n## Visual dHash Matches ({len(img_matched)})")
    for it in img_matched:
        lines.append(f"- `{it.source.name}` → `probable_original_of={it.probable_original_of}` (skipped)")

    lines.append(f"\n## Unmatched Files in `raw/NEEDS_NAMING.csv` ({len(needs_items)})")
    lines.append("- Review HTML: `raw/review/needs_naming.html`")

    lines.append(f"\n## Wing Check Warnings ({len(wing_warnings)})")
    if wing_warnings:
        lines.extend(f"- {w}" for w in wing_warnings)
    else:
        lines.append("- None")

    # Re-run validate_clip on all already-placed clips in raw/
    existing_clips = sorted(
        p for p in raw_dir.rglob("*.mp4") if "review" not in p.parts
    )
    lines.append(f"\n## Validation of Existing Placed Clips in `raw/` ({len(existing_clips)} clips)")
    ok_cnt = 0
    fail_cnt = 0
    for clip in existing_clips:
        vr = validate_clip(clip)
        if vr.ok:
            ok_cnt += 1
        else:
            fail_cnt += 1
        if not vr.ok or vr.warnings:
            status = "OK" if vr.ok else "FAIL"
            lines.append(f"- [{status}] `{clip.relative_to(repo_dir)}`")
            for e in vr.errors:
                lines.append(f"  - ERROR: {e}")
            for w in vr.warnings:
                lines.append(f"  - WARN: {w}")
    lines.append(f"- Summary: **{ok_cnt} OK**, **{fail_cnt} FAIL**")

    lines.append("\n## Completeness Report")
    lines.extend(_completeness_report(items))
    lines.append("")

    report_md.write_text("\n".join(lines), encoding="utf-8")
    return plan_csv, rename_csv, needs_csv, report_md


def apply_plan(items: list[VideoItem], meta: dict[str, Any], repo_dir: Path) -> None:
    raw_dir = repo_dir / "raw"
    plan_csv = raw_dir / "organize_plan.csv"
    rename_csv = raw_dir / "rename_map.csv"
    report_md = raw_dir / "ORGANIZE_REPORT.md"

    # Rename already-placed raw/block3/block3_f6_path13.mp4 (.yaml) -> path03 per R6
    old_13 = raw_dir / "block3" / "block3_f6_path13.mp4"
    new_03 = raw_dir / "block3" / "block3_f6_path03.mp4"
    if old_13.exists() and not new_03.exists():
        old_13.rename(new_03)
    old_13_yaml = old_13.with_suffix(".yaml")
    new_03_yaml = new_03.with_suffix(".yaml")
    if old_13_yaml.exists() and not new_03_yaml.exists():
        old_13_yaml.rename(new_03_yaml)

    keep_sources: set[str] = set()
    if plan_csv.exists():
        with plan_csv.open("r", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                if row.get("keep", "").strip().lower() in {"1", "true", "yes", "keep", "y"}:
                    keep_sources.add(row["source"])

    placed = 0
    skipped = 0
    remuxed = 0
    conflicts_remaining = 0
    verify_errors: list[str] = []

    for it in items:
        if it.action in ("invalid", "duplicate", "needs_naming"):
            continue
        if it.action == "conflict":
            if str(it.source) not in keep_sources:
                conflicts_remaining += 1
                continue
            it.action = "remux" if it.source.suffix.lower() != ".mp4" else ("clone" if _supports_apfs_clone() else "copy")

        if it.action == "skip":
            skipped += 1
            continue

        if it.target is None or it.parsed is None:
            continue

        if it.target.exists():
            skipped += 1
            continue

        it.target.parent.mkdir(parents=True, exist_ok=True)
        if it.action == "remux":
            subprocess.run(
                ["ffmpeg", "-y", "-i", str(it.source), "-c", "copy", str(it.target)],
                check=True,
                capture_output=True,
            )
            remuxed += 1
        else:
            _copy_or_clone(it.source, it.target)
            if it.target.stat().st_size != it.size or _sha256_first_8mb(it.target) != it.sha256_8mb:
                verify_errors.append(f"Hash/size mismatch after copy: {it.target}")
            placed += 1

        sc_path = it.target.with_suffix(".yaml")
        if not sc_path.exists():
            sc_path.write_text(_sidecar_content(it), encoding="utf-8")

    # Update rename_map.csv with R6 entries
    with rename_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["source", "rule_id", "original_name", "target_name", "clean_key", "action", "warnings"])
        for it in items:
            if it.rule_id in ("R1", "R2", "R3", "R4", "R6"):
                w.writerow([
                    str(it.source),
                    it.rule_id,
                    it.source.name,
                    it.target_filename,
                    it.room_meta.clean_key if it.room_meta else "",
                    it.action,
                    "; ".join(it.warnings),
                ])

    # Run validate_clip on ALL clips in raw/
    all_raw_clips = sorted(p for p in raw_dir.rglob("*.mp4") if "review" not in p.parts)
    val_lines = [
        f"# Footage Organize Report — Pass 3 (APPLY)",
        "",
        f"**Final counts:** placed={placed}, skipped={skipped}, remuxed={remuxed}, conflicts_remaining={conflicts_remaining}",
        "",
        f"## Post-Apply Validation (`pipeline.validate_clip`, {len(all_raw_clips)} clips)",
    ]
    ok_cnt = 0
    fail_cnt = 0
    for clip in all_raw_clips:
        vr = validate_clip(clip)
        if vr.ok:
            ok_cnt += 1
        else:
            fail_cnt += 1
        if not vr.ok or vr.warnings:
            status = "OK" if vr.ok else "FAIL"
            val_lines.append(f"- [{status}] `{clip.relative_to(repo_dir)}`")
            for e in vr.errors:
                val_lines.append(f"  - ERROR: {e}")
            for w in vr.warnings:
                val_lines.append(f"  - WARN: {w}")
    val_lines.append(f"- Summary: **{ok_cnt} OK**, **{fail_cnt} FAIL**")

    if verify_errors:
        val_lines.append("\n### Copy Verification Errors")
        val_lines.extend(f"- {e}" for e in verify_errors)

    val_lines.append("\n## Final Completeness Report")
    val_lines.extend(_completeness_report(items))
    val_lines.append("")

    report_md.write_text("\n".join(val_lines), encoding="utf-8")

    print(
        f"APPLY DONE: placed={placed}, skipped={skipped}, remuxed={remuxed}, "
        f"conflicts_remaining={conflicts_remaining}, validate_clip={ok_cnt} OK / {fail_cnt} FAIL"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Organize raw campus footage into CampusTwin raw/")
    parser.add_argument("--source", default="/Users/soumyadeepxd/Desktop/videos")
    parser.add_argument("--repo", default=str(REPO_ROOT))
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--dry-run", action="store_true", default=True)
    group.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    source_dir = Path(args.source)
    repo_dir = Path(args.repo)
    items, meta = scan_and_plan(source_dir, repo_dir)

    mode = "APPLY" if args.apply else "DRY RUN"
    if not args.apply:
        plan_csv, rename_csv, needs_csv, report_md = write_deliverables(items, meta, repo_dir, mode=mode)
        print(f"Wrote {plan_csv}, {rename_csv}, {needs_csv}, {report_md}")
    else:
        apply_plan(items, meta, repo_dir)


if __name__ == "__main__":
    main()
