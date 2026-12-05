"""Tests for Antigravity (agy) support in judge-agent-sessions.py.

Run: pytest -q tests/judge_agent_sessions_test.py
"""
from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
import time
from pathlib import Path

_SCRIPT = (
    Path(__file__).resolve().parent.parent
    / "modules/agents/skills/cmux-rebuild/scripts/judge-agent-sessions.py"
)
_spec = importlib.util.spec_from_file_location("judge_agent_sessions", _SCRIPT)
assert _spec and _spec.loader
jas = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = jas
_spec.loader.exec_module(jas)

AGY_ID = "11111111-2222-4333-8444-555555555555"
SUB_ID = "66666666-7777-4888-8999-aaaaaaaaaaaa"


def _write_transcript(root: Path, cid: str, records: list[dict]) -> Path:
    path = root / "brain" / cid / ".system_generated" / "logs" / "transcript.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(r) + "\n" for r in records))
    return path


def test_parse_agy_verdicts(tmp_path: Path) -> None:
    summaries = {
        AGY_ID: ("Test Session", "/Users/dh/projects/hails.info", False),
        SUB_ID: ("Subagent", "/Users/dh/projects/hails.info", True),
    }

    # Pending tool call at end -> pending-tool
    p_tool = _write_transcript(
        tmp_path,
        AGY_ID,
        [
            {"source": "USER_EXPLICIT", "type": "USER_INPUT", "created_at": "2026-12-05T09:00:00Z", "content": "<USER_REQUEST>\nFix bug\n</USER_REQUEST>"},
            {"source": "MODEL", "type": "PLANNER_RESPONSE", "created_at": "2026-12-05T09:00:05Z", "content": "Reading file.", "tool_calls": [{"name": "read_file"}]},
        ],
    )
    s = jas.parse_agy(p_tool, summaries)
    assert s is not None
    assert s.kind == "agy"
    assert s.verdict == "pending-tool"
    assert s.first_prompt == "Fix bug"
    assert s.repo == "hails.info"
    assert "--kind" in jas.resume_command(s) and "agy" in jas.resume_command(s)

    # Tool result unanswered -> mid-turn
    p_mid = _write_transcript(
        tmp_path,
        AGY_ID,
        [
            {"source": "USER_EXPLICIT", "type": "USER_INPUT", "created_at": "2026-12-05T09:00:00Z", "content": "<USER_REQUEST>\nFix bug\n</USER_REQUEST>"},
            {"source": "MODEL", "type": "PLANNER_RESPONSE", "created_at": "2026-12-05T09:00:05Z", "content": "Reading file.", "tool_calls": [{"name": "read_file"}]},
            {"source": "MODEL", "type": "GENERIC", "created_at": "2026-12-05T09:00:06Z", "content": "file contents"},
        ],
    )
    s_mid = jas.parse_agy(p_mid, summaries)
    assert s_mid is not None and s_mid.verdict == "mid-turn"

    # Finished completion report -> finished
    p_done = _write_transcript(
        tmp_path,
        AGY_ID,
        [
            {"source": "USER_EXPLICIT", "type": "USER_INPUT", "created_at": "2026-12-05T09:00:00Z", "content": "<USER_REQUEST>\nFix bug\n</USER_REQUEST>"},
            {"source": "MODEL", "type": "PLANNER_RESPONSE", "created_at": "2026-12-05T09:00:05Z", "content": "Done and pushed."},
        ],
    )
    s_done = jas.parse_agy(p_done, summaries)
    assert s_done is not None and s_done.verdict == "finished"

    # Subagent is skipped
    p_sub = _write_transcript(
        tmp_path,
        SUB_ID,
        [
            {"source": "USER_EXPLICIT", "type": "USER_INPUT", "created_at": "2026-12-05T09:00:00Z", "content": "Research X"},
            {"source": "MODEL", "type": "PLANNER_RESPONSE", "created_at": "2026-12-05T09:00:05Z", "content": "Done."},
        ],
    )
    assert jas.parse_agy(p_sub, summaries) is None


def test_live_agy_sessions_detects_flocked_presence(tmp_path: Path, monkeypatch) -> None:
    presence = tmp_path / "presence"
    presence.mkdir()
    live_lock = presence / f"{AGY_ID}.lock"
    dead_lock = presence / f"{SUB_ID}.lock"
    live_lock.touch()
    dead_lock.touch()

    monkeypatch.setattr(jas, "AGY_STORES", [tmp_path])

    # Hold an exclusive flock from a child process (same-process flock wouldn't conflict).
    holder = subprocess.Popen(
        [
            sys.executable,
            "-c",
            "import fcntl, sys, time; f = open(sys.argv[1], 'r+'); "
            "fcntl.flock(f, fcntl.LOCK_EX); print('locked', flush=True); time.sleep(30)",
            str(live_lock),
        ],
        stdout=subprocess.PIPE,
        text=True,
    )
    try:
        assert holder.stdout and holder.stdout.readline().strip() == "locked"
        live = jas.live_agy_sessions()
        assert AGY_ID in live
        assert SUB_ID not in live
    finally:
        holder.terminate()
        holder.wait(timeout=5)

    # Once the holder exits, the OS releases the lock immediately.
    time.sleep(0.05)
    assert jas.live_agy_sessions() == {}
