"""Regression pins for clean-empty-surfaces.py: it closes surfaces, so a failed read is never
"empty". cmux_tree() fails loud; classify() answers `unknown` or `keep`.

A timed-out `cmux tree` used to parse as zero surfaces and print "no empty surfaces" —
indistinguishable from a genuinely clean tree, silently cancelling the cleanup (PR #112).
Pin both directions: persistent failure (nonzero exit, empty output, or a hang) raises
TreeSnapshotError instead of degrading to an empty snapshot, and a mid-retry success
returns the snapshot.

Run: pytest -q tests/clean_empty_surfaces_test.py
"""
from __future__ import annotations

import importlib.util
import subprocess
from pathlib import Path

import pytest

_SCRIPT = (
    Path(__file__).resolve().parent.parent
    / "modules/agents/skills/cmux-rebuild/scripts/clean-empty-surfaces.py"
)
_spec = importlib.util.spec_from_file_location("clean_empty_surfaces", _SCRIPT)
assert _spec and _spec.loader
ces = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ces)

GOOD_TREE = (
    '├── workspace workspace:13 CD036294-1111-2222-3333-44445555C456 "decal"\n'
    '│   ├── surface surface:26 AD03747D-1111-2222-3333-444455554665 [terminal] "decal-62"\n'
)


def _fake_run(outcomes: list, calls: list):
    """Each outcome is (returncode, stdout) or a subprocess.TimeoutExpired to raise."""

    def run(cmd, **kw):
        calls.append(cmd)
        outcome = outcomes[min(len(calls) - 1, len(outcomes) - 1)]
        if isinstance(outcome, subprocess.TimeoutExpired):
            raise outcome
        rc, out = outcome
        return subprocess.CompletedProcess(cmd, rc, stdout=out, stderr="tree timed out")

    return run


def test_persistent_failure_raises_after_all_attempts(monkeypatch) -> None:
    calls: list = []
    monkeypatch.setattr(ces, "TREE_RETRY_WAIT", 0)
    monkeypatch.setattr(ces.subprocess, "run", _fake_run([(1, "")], calls))
    with pytest.raises(ces.TreeSnapshotError):
        ces.cmux_tree()
    assert len(calls) == ces.TREE_ATTEMPTS


def test_zero_surface_snapshot_is_unreadable_not_clean(monkeypatch) -> None:
    # The old behavior: rc 0 with no surface rows parsed as "no empty surfaces" — success-shaped.
    calls: list = []
    monkeypatch.setattr(ces, "TREE_RETRY_WAIT", 0)
    monkeypatch.setattr(ces.subprocess, "run", _fake_run([(0, "")], calls))
    with pytest.raises(ces.TreeSnapshotError):
        ces.cmux_tree()


def test_mid_retry_success_returns_snapshot(monkeypatch) -> None:
    calls: list = []
    monkeypatch.setattr(ces, "TREE_RETRY_WAIT", 0)
    monkeypatch.setattr(ces.subprocess, "run", _fake_run([(1, ""), (0, GOOD_TREE)], calls))
    assert ces.cmux_tree() == GOOD_TREE
    assert len(calls) == 2


def test_hung_call_is_a_retryable_attempt(monkeypatch) -> None:
    calls: list = []
    hang = subprocess.TimeoutExpired(["cmux", "tree"], ces.TREE_TIMEOUT)
    monkeypatch.setattr(ces, "TREE_RETRY_WAIT", 0)
    monkeypatch.setattr(ces.subprocess, "run", _fake_run([hang, (0, GOOD_TREE)], calls))
    assert ces.cmux_tree() == GOOD_TREE
    assert len(calls) == 2


SURFACE = {"ref": "surface:26", "uuid": "AD03747D-1111-2222-3333-444455554665",
           "kind": "terminal", "title": "t", "ws": {"uuid": "CD036294"}}
TOP = "0\t1\t1\tprocess\t100\tsurface:26\tzsh\n0\t1\t1\tprocess\t900\tsurface:1\tzsh"
IDLE_PS = "100 1 -zsh\n900 1 -zsh"


def _classify(monkeypatch, *, screen="$ ", binding="", top=TOP, ps=IDLE_PS) -> str:
    """The verdict with each read answered by a string, or failing (None) / hanging ("hang")."""

    def run(cmd, **kw):
        if cmd[0] == "ps":
            out = ps
        else:
            out = {"read-screen": screen, "surface": binding, "top": top}[cmd[1]]
        if out == "hang":
            raise subprocess.TimeoutExpired(cmd, kw["timeout"])
        return subprocess.CompletedProcess(cmd, out is None, stdout=out or "", stderr="boom")

    monkeypatch.setattr(ces.subprocess, "run", run)
    monkeypatch.setattr(ces.time, "sleep", lambda _: None)
    return ces.classify(SURFACE, set())[0]


@pytest.mark.parametrize("failure", [None, "hang"])
@pytest.mark.parametrize("read", ["screen", "binding"])
def test_failed_surface_read_is_unknown(monkeypatch, read: str, failure) -> None:
    assert _classify(monkeypatch, **{read: failure}) == "unknown"


@pytest.mark.parametrize("read", ["top", "ps"])
@pytest.mark.parametrize("screen", ["", "$ "])
def test_unreadable_process_tree_is_unknown(monkeypatch, read: str, screen: str) -> None:
    assert _classify(monkeypatch, screen=screen, **{read: None}) == "unknown"


@pytest.mark.parametrize("job", ["sleep 3600", "bash ./serve.sh", "grep -r x /", "sh -c wait"])
@pytest.mark.parametrize("screen", ["", "$ run-it"])
def test_shell_with_a_running_job_is_kept(monkeypatch, job: str, screen: str) -> None:
    assert _classify(monkeypatch, screen=screen, ps=f"{IDLE_PS}\n101 100 {job}") == "keep"


@pytest.mark.parametrize("shell", ["-zsh", "/bin/zsh -il", "-/bin/bash", "login -flp me /bin/zsh"])
def test_idle_shell_is_still_empty(monkeypatch, shell: str) -> None:
    assert _classify(monkeypatch, ps=f"100 1 {shell}\n900 1 -zsh") == "empty-idle-shell"


def test_failed_ps_never_reads_as_no_running_sessions(monkeypatch) -> None:
    monkeypatch.setattr(ces.subprocess, "run", _fake_run([(1, "")], []))
    with pytest.raises(RuntimeError, match="ps failed"):
        ces._RD.local_meaningful()


def test_exited_terminal_is_still_a_husk(monkeypatch) -> None:
    others_only = "0\t1\t1\tprocess\t900\tsurface:1\tzsh"
    assert _classify(monkeypatch, screen="", top=others_only) == "empty-dead-husk"
    assert _classify(monkeypatch, top=others_only) == "unknown"
