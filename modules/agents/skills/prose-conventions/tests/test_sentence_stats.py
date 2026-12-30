"""Tests for the markdown stripping in sentence-stats.sh.

Run: uv run --no-project --with pytest pytest tests/test_sentence_stats.py -q
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

_SCRIPT = Path(__file__).resolve().parent.parent / "sentence-stats.sh"


@pytest.mark.parametrize(
    ("markdown", "sentence"),
    [
        (
            "Read [the docs](http://x.y) and [more & more](u) today.",
            "8 words  Read the docs and more & more today",
        ),
        ("Look at ![alt text](i.png) this image now.", "5 words  Look at this image now"),
        ("A badge [![alt](i.png)](u) sits here now.", "5 words  A badge sits here now"),
    ],
)
def test_links_keep_their_text_and_images_go(tmp_path: Path, markdown: str, sentence: str) -> None:
    sample = tmp_path / "sample.md"
    sample.write_text(markdown + "\n")
    run = subprocess.run(["bash", _SCRIPT, sample], capture_output=True, text=True, check=True)
    first = run.stdout.splitlines()[0].replace("\033[2m", "").replace("\033[0m", "")
    assert " ".join(first.split()) == " ".join(sentence.split())
