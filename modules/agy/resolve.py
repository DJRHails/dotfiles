#!/usr/bin/env python3
"""Resolve an Antigravity conversation UUID (or unique prefix) and its workspace."""

from __future__ import annotations

import json
import os
import re
import sqlite3
import sys
from pathlib import Path
from urllib.parse import unquote, urlparse

_PREFIX_RE = re.compile(r"^[0-9a-fA-F-]{4,36}$")
_UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"
)


def _antigravity_dirs() -> list[Path]:
    override = os.environ.get("ANTIGRAVITY_HOME")
    if override:
        p = Path(override).expanduser()
        return [p] if p.is_dir() else []
    gemini = Path.home() / ".gemini"
    if not gemini.is_dir():
        return []
    return sorted(p for p in gemini.glob("antigravity*") if p.is_dir())


def _first_workspace(raw: str) -> str:
    if not raw:
        return ""
    try:
        uris = json.loads(raw)
    except json.JSONDecodeError:
        return ""
    if not isinstance(uris, list):
        return ""
    for uri in uris:
        if not isinstance(uri, str):
            continue
        parsed = urlparse(uri)
        if parsed.scheme == "file" and parsed.path:
            return unquote(parsed.path)
        if uri.startswith("/"):
            return uri
    return ""


def _load_summaries(agy_dirs: list[Path]) -> dict[str, tuple[str, bool]]:
    """Return conversation_id -> (workspace_path, is_subagent)."""
    out: dict[str, tuple[str, bool]] = {}
    for agy_dir in agy_dirs:
        db_path = agy_dir / "conversation_summaries.db"
        if not db_path.exists():
            continue
        try:
            conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=1.0)
            try:
                rows = conn.execute(
                    "SELECT conversation_id, workspace_uris, "
                    "parent_conversation_id, nesting_depth "
                    "FROM conversation_summaries"
                ).fetchall()
            finally:
                conn.close()
        except (sqlite3.Error, OSError) as error:
            # Without the summaries a subagent would pass as resumable and the workspace is lost.
            raise ValueError(f"cannot read {db_path}: {error}") from error
        for cid, uris, parent_id, depth in rows:
            if not cid:
                continue
            out[cid.lower()] = (_first_workspace(uris or ""), bool(parent_id) or bool(depth))
    return out


def resolve(prefix: str) -> dict[str, str]:
    if not _PREFIX_RE.fullmatch(prefix):
        raise ValueError("expected a session UUID or a prefix of at least four characters")
    needle = prefix.lower()
    agy_dirs = _antigravity_dirs()
    summaries = _load_summaries(agy_dirs)

    candidates: dict[str, int] = {}  # conversation_id -> latest mtime_ns
    for agy_dir in agy_dirs:
        brain = agy_dir / "brain"
        if brain.is_dir():
            for conv_dir in brain.iterdir():
                cid = conv_dir.name.lower()
                if not _UUID_RE.match(cid) or not cid.startswith(needle):
                    continue
                transcript = conv_dir / ".system_generated" / "logs" / "transcript.jsonl"
                if transcript.exists():
                    mtime = transcript.stat().st_mtime_ns
                    candidates[cid] = max(candidates.get(cid, 0), mtime)
        convs = agy_dir / "conversations"
        if convs.is_dir():
            for pb in convs.glob(f"{needle}*.pb"):
                cid = pb.stem.lower()
                if _UUID_RE.match(cid) and cid.startswith(needle):
                    mtime = pb.stat().st_mtime_ns
                    candidates[cid] = max(candidates.get(cid, 0), mtime)

    # Exclude subagents — only top-level conversations are resumable.
    resumable = [
        cid for cid in sorted(candidates)
        if not summaries.get(cid, ("", False))[1]
    ]
    if not resumable:
        raise ValueError(f"no session '{prefix}' under ~/.gemini/antigravity*")
    if len(resumable) > 1:
        raise ValueError(
            f"'{prefix}' is ambiguous — it prefixes {len(resumable)} sessions:\n  "
            + "\n  ".join(resumable)
        )
    cid = resumable[0]
    cwd = summaries.get(cid, ("", False))[0]
    return {"id": cid, "cwd": cwd}


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("agy::resume: usage: agy::resume <session-id-or-prefix> [options...]", file=sys.stderr)
        sys.exit(1)
    try:
        print(json.dumps(resolve(sys.argv[1])))
    except (ValueError, OSError) as error:
        print(f"agy::resume: {error}", file=sys.stderr)
        sys.exit(1)
