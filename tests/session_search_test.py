"""Tests for Antigravity support in session-search (modules/agents/skills/session-search/scripts/search.py).

Run: pytest -q tests/session_search_test.py
"""
from __future__ import annotations

import importlib.util
import json
import sqlite3
import sys
from pathlib import Path

import pytest

_SCRIPT = (
    Path(__file__).resolve().parent.parent
    / "modules/agents/skills/session-search/scripts/search.py"
)
_spec = importlib.util.spec_from_file_location("session_search", _SCRIPT)
assert _spec and _spec.loader
ss = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = ss
_spec.loader.exec_module(ss)

TOP_ID = "11111111-2222-4333-8444-555555555555"
SUB_ID = "66666666-7777-4888-8999-aaaaaaaaaaaa"
OTHER_ID = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff"


def _init_summaries_db(agy_dir: Path, rows: list[tuple]) -> None:
    db_path = agy_dir / "conversation_summaries.db"
    conn = sqlite3.connect(db_path)
    conn.execute(
        """
        CREATE TABLE conversation_summaries (
            conversation_id TEXT PRIMARY KEY,
            title TEXT NOT NULL DEFAULT "",
            preview TEXT NOT NULL DEFAULT "",
            last_modified_time TEXT NOT NULL DEFAULT "",
            workspace_uris TEXT NOT NULL DEFAULT "[]",
            parent_conversation_id TEXT NOT NULL DEFAULT "",
            nesting_depth INTEGER NOT NULL DEFAULT 0
        )
        """
    )
    conn.executemany(
        "INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?, ?)",
        rows,
    )
    conn.commit()
    conn.close()


def _write_transcript(agy_dir: Path, cid: str, records: list[dict]) -> Path:
    path = agy_dir / "brain" / cid / ".system_generated" / "logs" / "transcript.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(r) + "\n" for r in records))
    return path


def test_agy_transcript_search_and_metadata(tmp_path: Path, monkeypatch) -> None:
    agy_dir = tmp_path / "antigravity-cli"
    agy_dir.mkdir()
    _init_summaries_db(
        agy_dir,
        [
            (
                TOP_ID,
                "Hacked Essay Edits",
                "Give me variations",
                "2026-12-05 09:30:00+00:00",
                json.dumps(["file:///Users/dh/projects/hails.info"]),
                "",
                0,
            ),
            (
                SUB_ID,
                "Subagent Research",
                "",
                "2026-12-05 09:31:00+00:00",
                json.dumps(["file:///Users/dh/projects/hails.info"]),
                TOP_ID,
                1,
            ),
            (
                OTHER_ID,
                "Other Repo",
                "",
                "2026-12-05 09:32:00+00:00",
                json.dumps(["file:///Users/dh/projects/dotfiles"]),
                "",
                0,
            ),
        ],
    )
    _write_transcript(
        agy_dir,
        TOP_ID,
        [
            {
                "source": "USER_EXPLICIT",
                "type": "USER_INPUT",
                "created_at": "2026-12-05T09:00:00Z",
                "content": "<USER_REQUEST>\nFind brutalist metaphor\n</USER_REQUEST>\n<ADDITIONAL_METADATA>ignored</ADDITIONAL_METADATA>",
            },
            {
                "source": "MODEL",
                "type": "GENERIC",
                "created_at": "2026-12-05T09:00:05Z",
                "content": "tool output containing brutalist secret",
            },
            {
                "source": "MODEL",
                "type": "PLANNER_RESPONSE",
                "created_at": "2026-12-05T09:00:10Z",
                "content": "How about a brutalist council block?",
                "thinking": "Considering brutalist architecture.",
            },
        ],
    )
    _write_transcript(
        agy_dir,
        SUB_ID,
        [
            {
                "source": "MODEL",
                "type": "PLANNER_RESPONSE",
                "content": "Subagent also mentions brutalist.",
            }
        ],
    )
    _write_transcript(
        agy_dir,
        OTHER_ID,
        [
            {
                "source": "MODEL",
                "type": "PLANNER_RESPONSE",
                "content": "Dotfiles also mentions brutalist.",
            }
        ],
    )

    monkeypatch.setattr(ss, "PROJECTS_DIRS", [])
    monkeypatch.setattr(ss, "PI_SESSIONS_DIR", tmp_path / "no-pi")
    monkeypatch.setattr(ss, "ANTIGRAVITY_DIRS", [agy_dir])

    summaries = ss.load_agy_summaries()
    files = ss.find_session_files(project_filter="hails.info", agy_summaries=summaries)
    assert [f.file_id for f in files] == [TOP_ID]
    assert files[0].source == ss.SessionSource.AGY

    matches = ss.search_session(files[0], ["brutalist"], context_chars=120)
    # Matches user request + assistant content + assistant thinking, skips GENERIC tool output
    assert len(matches) == 3
    assert [m.role for m in matches] == ["user", "assistant", "assistant"]
    assert "<USER_REQUEST>" not in matches[0].snippet

    result = ss.build_result(files[0], matches, {}, summaries)
    assert result.display == "Hacked Essay Edits"
    assert result.project == "/Users/dh/projects/hails.info"
    assert ss._format_location(result) == f"Resume:   agy::resume {TOP_ID}"


def test_agy_artifacts_discovered_and_internal_dirs_skipped(tmp_path: Path, monkeypatch) -> None:
    agy_dir = tmp_path / "antigravity-cli"
    agy_dir.mkdir()
    _init_summaries_db(
        agy_dir,
        [
            (
                TOP_ID,
                "Plan Session",
                "",
                "2026-12-05 09:30:00+00:00",
                json.dumps(["file:///Users/dh/projects/kb"]),
                "",
                0,
            ),
        ],
    )
    conv_dir = agy_dir / "brain" / TOP_ID
    (conv_dir / "plan.md").parent.mkdir(parents=True, exist_ok=True)
    (conv_dir / "plan.md").write_text("# Migration plan\nMove to Antigravity.\n")
    (conv_dir / "scratch").mkdir()
    (conv_dir / "scratch" / "temp.md").write_text("scratch mentions Antigravity")
    (conv_dir / ".system_generated").mkdir()
    (conv_dir / ".system_generated" / "internal.md").write_text("internal mentions Antigravity")

    monkeypatch.setattr(ss, "PROJECTS_DIRS", [])
    monkeypatch.setattr(ss, "PI_SESSIONS_DIR", tmp_path / "no-pi")
    monkeypatch.setattr(ss, "ANTIGRAVITY_DIRS", [agy_dir])

    summaries = ss.load_agy_summaries()
    files = ss.find_session_files(project_filter="kb", agy_summaries=summaries)
    assert len(files) == 1
    assert files[0].source == ss.SessionSource.AGY_ARTIFACT
    assert files[0].path.name == "plan.md"

    matches = ss.search_session(files[0], ["antigravity"], context_chars=80)
    assert len(matches) == 1
    result = ss.build_result(files[0], matches, {}, summaries)
    assert result.display == "(agy artifact: plan.md)"
    assert ss._format_location(result) == f"File:     {conv_dir / 'plan.md'}"


def test_unreadable_agy_summaries_db_warns(tmp_path: Path, monkeypatch, capsys) -> None:
    agy_dir = tmp_path / "antigravity-cli"
    agy_dir.mkdir()
    conn = sqlite3.connect(agy_dir / "conversation_summaries.db")
    conn.execute("CREATE TABLE conversation_summaries (conversation_id TEXT, title TEXT)")
    conn.commit()
    conn.close()
    monkeypatch.setattr(ss, "ANTIGRAVITY_DIRS", [agy_dir])

    assert ss.load_agy_summaries() == {}
    err = capsys.readouterr().err
    assert "conversation_summaries.db" in err
    assert "no such column" in err


@pytest.mark.parametrize("query", ['say "hello"', r"C:\Users"])
def test_query_with_json_escaped_characters_matches(tmp_path: Path, query: str) -> None:
    path = tmp_path / "session.jsonl"
    record = {"type": "user", "message": {"role": "user", "content": f"we {query} here"}}
    path.write_text(json.dumps(record) + "\n")
    session = ss.SessionFile(file_id=TOP_ID, path=path, source=ss.SessionSource.CLAUDE)
    assert ss.search_session(session, [query], 80)
