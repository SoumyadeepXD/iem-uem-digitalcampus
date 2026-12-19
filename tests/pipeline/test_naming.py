from pathlib import Path

import pytest

from pipeline.naming import (
    InvalidClipNameError,
    parse_clip_filename,
    select_latest_clips,
    sidecar_path_for,
)


def test_valid_clip_names():
    p1 = parse_clip_filename("blockA_f1_path01.mp4")
    assert p1.zone == "blockA"
    assert p1.floor_code == "f1"
    assert p1.num == "01"
    assert p1.is_reverse is False
    assert p1.version == 0
    assert p1.path_id == "blockA_f1_path01"
    assert p1.level_id == "blockA_f1"
    assert p1.level_kind == "floor"

    p2 = parse_clip_filename("outdoor_na_path07_rev.mp4")
    assert p2.zone == "outdoor"
    assert p2.floor_code == "na"
    assert p2.is_reverse is True
    assert p2.path_id == "outdoor_na_path07_rev"
    assert p2.base_path_id == "outdoor_na_path07"
    assert p2.level_id == "outdoor_na"
    assert p2.level_kind == "outdoor"

    p3 = parse_clip_filename("/raw/library/library_g_path01_v2.mp4")
    assert p3.zone == "library"
    assert p3.floor_code == "g"
    assert p3.version == 2
    assert p3.path_id == "library_g_path01"
    assert p3.level_id == "library_g"
    assert p3.level_kind == "floor"


@pytest.mark.parametrize(
    "bad_name",
    [
        "IMG_1234.mp4",
        "blocka_f1_path1.mp4",
        "blockA f1_path01.mp4",
        "blockA_f1_path01 .mp4",
        "outdoor_g_path01.mp4",
        "blockA_na_path01.mp4",
        "123_g_path01.mp4",
        "blockA_f1_path01.mov",
    ],
)
def test_rejected_clip_names(bad_name: str):
    with pytest.raises(InvalidClipNameError):
        parse_clip_filename(bad_name)


def test_select_latest_clips():
    selected = select_latest_clips(
        [
            "raw/library/library_g_path01.mp4",
            "raw/library/library_g_path01_v2.mp4",
            "raw/library/library_g_path01_v1.mp4",
            "raw/outdoor/outdoor_na_path01_rev.mp4",
        ]
    )
    assert set(selected.keys()) == {"library_g_path01", "outdoor_na_path01_rev"}
    parsed, path = selected["library_g_path01"]
    assert parsed.version == 2
    assert path == Path("raw/library/library_g_path01_v2.mp4")


def test_sidecar_path_for():
    assert sidecar_path_for("raw/blockA/blockA_f1_path01.mp4") == Path(
        "raw/blockA/blockA_f1_path01.yaml"
    )
