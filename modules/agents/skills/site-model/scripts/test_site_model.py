"""Offline tests for site_model.py and survey.py: nothing here touches a website or GitHub.

Run: uv run --no-project --with 'pytest,typer,httpx[http2]' pytest scripts/test_site_model.py -q
"""

import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest
import site_model
import survey
import typer

MODEL = """---
site: example.com
checked: never
---

# example.com

## Commands

- `echo hi`

## Map

One page.

## Rules

- Do this (2026-01-31).

## Unconfirmed

- It may be slow. Until confirmed: wait.
"""
SITE = """# /// script
# requires-python = ">=3.12"
# dependencies = ["typer==0.29.5"]
# ///
import typer

app = typer.Typer()


@app.command()
def echo(text: str) -> None:
    print("said", text)


@app.command("post-it")
def post(text: str, yes: bool = False) -> None:
    print("would post", text)


if __name__ == "__main__":
    app()
"""
CASES = [{"args": ["echo", "hi"], "expect": ["said hi"]}]


@pytest.fixture
def draft(tmp_path, monkeypatch) -> Path:
    monkeypatch.setenv("SITE_MODELS_HOME", str(tmp_path))
    folder = tmp_path / "drafts" / "example.com"
    folder.mkdir(parents=True)
    (folder / "model.md").write_text(MODEL)
    (folder / "site.py").write_text(SITE)
    (folder / "cases.json").write_text(json.dumps(CASES))
    return folder


@pytest.mark.parametrize(
    ("target", "host"),
    [
        ("https://www.Example.com/a?b=c", "example.com"),
        ("example.com", "example.com"),
        ("old.reddit.com/r/x", "old.reddit.com"),
    ],
)
def test_host_of(target, host):
    assert site_model.host_of(target) == host


@pytest.mark.parametrize("target", ["", "localhost", "../../etc", "https://"])
def test_host_of_refuses_what_is_not_a_site(target):
    with pytest.raises(typer.Exit):
        site_model.host_of(target)


def test_locate_falls_back_to_the_parent_domain(draft):
    assert site_model.locate(draft.parent, "https://docs.example.com/x") == draft
    assert site_model.locate(draft.parent, "https://notexample.com") is None


def test_locate_follows_aliases(draft):
    model = MODEL.replace("checked: never", "aliases: example.org, ex.am\nchecked: never")
    (draft / "model.md").write_text(model)
    assert site_model.locate(draft.parent, "https://www.ex.am/x") == draft
    assert site_model.locate(draft.parent, "https://other.org") is None


def test_commands_reads_names_and_spots_writes():
    found = {c.name: c.writes for c in site_model.commands(SITE)}
    assert found == {"echo": False, "post-it": True}


def test_good_draft_has_no_problems(draft):
    assert site_model.lint(draft) == []


@pytest.mark.parametrize(
    ("old", "new", "problem"),
    [
        ("Until confirmed: wait.", "Actively test this.", "unconfirmed item lacks"),
        ("## Map", "## Layout", "no `## Map` heading"),
        ("One page.", "TODO", "still has a TODO"),
        ("One page.", "word " * 901, "the limit is 900"),
        ("checked: never\n", "", "needs a `checked: never` line"),
    ],
)
def test_lint_model(old, new, problem):
    assert any(problem in p for p in site_model.lint_model(MODEL.replace(old, new)))


@pytest.mark.parametrize(
    ("aliases", "count"),
    [
        ("other.org, ex.am", 0),
        ("[other.org, ex.am]", 2),
        ("www.other.org", 1),
        ("Other.org", 1),
        ("https://other.org", 1),
        ("other.org ex.am", 1),
        ("\n  - other.org", 1),
    ],
)
def test_lint_model_rejects_aliases_that_never_match(aliases, count):
    model = MODEL.replace("checked: never", f"aliases: {aliases}\nchecked: never")
    problems = site_model.lint_model(model)
    assert len([p for p in problems if "never matches" in p]) == len(problems) == count


@pytest.mark.parametrize(
    ("cases", "problem"),
    [
        ([], "`echo` has no case"),
        ([*CASES, {"args": ["post-it", "x"], "expect": ["would"]}], "would change the site"),
        ([{"args": ["echo", "x"], "expect": []}], "expects nothing"),
    ],
)
def test_lint_cases(cases, problem):
    found = site_model.commands(SITE)
    assert any(problem in p for p in site_model.lint_cases(found, cases))


def test_the_template_is_rejected_until_it_is_filled_in(draft):
    shutil.copytree(site_model.TEMPLATE, draft, dirs_exist_ok=True)
    assert any("TODO" in p for p in site_model.lint(draft))


def test_check_stamps_the_date_only_when_cases_pass(draft):
    site_model.check("example.com")
    assert "checked: never" not in (draft / "model.md").read_text()

    (draft / "model.md").write_text(MODEL)
    (draft / "cases.json").write_text(json.dumps([{"args": ["echo", "hi"], "expect": ["bye"]}]))
    with pytest.raises(typer.Exit):
        site_model.check("example.com")
    assert "checked: never" in (draft / "model.md").read_text()


def test_publish_refuses_when_the_site_changed_upstream(draft, tmp_path, monkeypatch):
    def git(*args: str, cwd: Path) -> str:
        env = os.environ | {"GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_SYSTEM": "/dev/null"}
        who = ["-c", "user.name=t", "-c", "user.email=t@example.com"]
        done = subprocess.run(
            ["git", *who, *args], cwd=cwd, env=env, check=True, capture_output=True
        )
        return done.stdout.decode().strip()

    origin = tmp_path / "origin"
    (origin / "sites/example.com").mkdir(parents=True)
    git("init", "-q", "-b", "main", cwd=origin)
    (origin / "sites/example.com/model.md").write_text("first")
    git("add", ".", cwd=origin)
    git("commit", "-qm", "first", cwd=origin)
    (tmp_path / "drafts/.example.com.base").write_text(git("rev-parse", "HEAD", cwd=origin))
    git("clone", "-q", str(origin), str(tmp_path / "store"), cwd=tmp_path)
    (origin / "sites/example.com/model.md").write_text("someone else's change")
    git("commit", "-qam", "second", cwd=origin)

    monkeypatch.setattr(site_model, "verify", lambda _: pytest.fail("went past the check"))
    with pytest.raises(typer.Exit):
        site_model.publish("example.com", "mine")
    assert draft.exists()


@pytest.mark.parametrize(
    ("path", "expected"),
    [
        ("/posts/8XHBaugB5S3r27MG9/some-long-title", "/posts/{}/{}"),
        ("/api/i/users.UsersService/GetUser", "/api/i/users.UsersService/GetUser"),
        ("/discussion/744536", "/discussion/{}"),
    ],
)
def test_pattern(path, expected):
    assert survey.pattern(path) == expected


def test_survey_masks_private_fields_and_never_prints_responses():
    def entry(url: str, body: dict) -> dict:
        return {
            "request": {"method": "POST", "url": url, "postData": {"text": json.dumps(body)}},
            "response": {
                "status": 200,
                "content": {"mimeType": "application/json", "text": '{"name": "Ada Lovelace"}'},
            },
        }

    body = {"sortBy": "HOT", "author": "ANY", "csrfToken": "s3cret", "password": "hunter2"}
    entries = [entry("https://example.com/api/list", body)] * 2
    entries.append(entry("https://analytics.test/collect", {}))
    calls = survey.data_calls({"log": {"entries": entries}}, "example.com")
    text = survey.report("https://example.com", {}, calls, ([], []))
    assert [c["times"] for c in calls] == [2]
    assert "HOT" in text and "ANY" in text
    assert not any(private in text for private in ("s3cret", "hunter2", "Lovelace"))
