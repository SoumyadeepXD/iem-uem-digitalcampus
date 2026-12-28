"""Pre-ingest clip validator (Phase 4 Task 6)."""

from __future__ import annotations

import argparse
import sys
from dataclasses import dataclass, field
from pathlib import Path

from pipeline.analyze import probe_video
from pipeline.config import load_config
from pipeline.naming import InvalidClipNameError, parse_clip_filename, sidecar_path_for
from pipeline.sidecar import load_sidecar


@dataclass
class ClipValidationResult:
    clip_path: Path
    ok: bool
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def validate_clip(clip_path: str | Path) -> ClipValidationResult:
    p = Path(clip_path)
    errors: list[str] = []
    warnings: list[str] = []

    if not p.exists():
        return ClipValidationResult(p, ok=False, errors=[f"File not found: {p}"])

    try:
        parse_clip_filename(p)
    except InvalidClipNameError as exc:
        errors.append(str(exc))

    sc_path = sidecar_path_for(p)
    if not sc_path.exists():
        warnings.append(f"Missing sidecar YAML: {sc_path.name}")
    else:
        try:
            load_sidecar(sc_path)
        except Exception as exc:
            errors.append(f"Invalid sidecar {sc_path.name}: {exc}")

    try:
        cfg = load_config()
        cap_cfg = cfg.get("capture", {})
        min_dur = float(cap_cfg.get("min_duration_sec", 3.0))
        warn_dur = float(cap_cfg.get("warn_duration_sec", 10.0))

        info = probe_video(p)
        w, h = int(info["width"]), int(info["height"])
        fps = float(info["src_fps"])
        dur = float(info["duration_sec"])

        if w <= h:
            errors.append(f"Clip must be landscape (got {w}x{h})")
        if w < 1280:
            warnings.append(f"Resolution {w}x{h} is below 1280px")
        elif w < 1920:
            warnings.append(f"Resolution {w}x{h} is below 1920px capture target")
        if dur < min_dur:
            errors.append(f"Duration too short: {dur:.1f}s < {min_dur:.1f}s")
        elif dur < warn_dur:
            warnings.append(f"Duration {dur:.1f}s is below {warn_dur:.1f}s")
        if fps < 24.0:
            errors.append(f"FPS too low: {fps:.1f} < 24.0")
    except Exception as exc:
        errors.append(f"Failed to probe video: {exc}")

    return ClipValidationResult(p, ok=(len(errors) == 0), errors=errors, warnings=warnings)


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate raw capture clips")
    parser.add_argument("targets", nargs="+", help="Clip .mp4 files or directories")
    args = parser.parse_args()

    clips: list[Path] = []
    for t in args.targets:
        tp = Path(t)
        if tp.is_dir():
            clips.extend(sorted(tp.rglob("*.mp4")))
        else:
            clips.append(tp)

    if not clips:
        print("No .mp4 clips found.")
        sys.exit(1)

    any_error = False
    for clip in clips:
        res = validate_clip(clip)
        status = "OK" if res.ok else "FAIL"
        print(f"[{status}] {clip}")
        for e in res.errors:
            any_error = True
            print(f"  ERROR: {e}")
        for w in res.warnings:
            print(f"  WARN:  {w}")

    sys.exit(1 if any_error else 0)


if __name__ == "__main__":
    main()
