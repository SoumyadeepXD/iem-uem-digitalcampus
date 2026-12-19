from pathlib import Path

import pytest
from pydantic import ValidationError

from pipeline.sidecar import load_sidecar


def test_load_valid_sidecar(tmp_path: Path):
    p = tmp_path / "blockA_f1_path01.yaml"
    p.write_text(
        """
start_label: Main entrance
end_label: Lab corridor end
length_m: 42
trim_start_sec: 1.5
trim_end_sec: 118.0
spacing_m: 0.6
junctions:
  - time_sec: 18
    links_to: blockA_f1_path02
notes: "test"
""",
        encoding="utf-8",
    )
    sc = load_sidecar(p)
    assert sc.start_label == "Main entrance"
    assert sc.end_label == "Lab corridor end"
    assert sc.length_m == 42
    assert len(sc.junctions) == 1
    assert sc.junctions[0].links_to == "blockA_f1_path02"


def test_sidecar_missing_required(tmp_path: Path):
    p = tmp_path / "bad.yaml"
    p.write_text("start_label: Only start\n", encoding="utf-8")
    with pytest.raises(ValidationError):
        load_sidecar(p)


def test_sidecar_invalid_trim_order(tmp_path: Path):
    p = tmp_path / "bad_trim.yaml"
    p.write_text(
        "start_label: A\nend_label: B\ntrim_start_sec: 10\ntrim_end_sec: 5\n",
        encoding="utf-8",
    )
    with pytest.raises(ValidationError):
        load_sidecar(p)
