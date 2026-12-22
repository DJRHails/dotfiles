"""Offline tests for site_model.py and survey.py: nothing here touches a website or GitHub.
They need `gitleaks` installed, as `check` does.

Run: uv run --no-project --with 'pytest,typer,httpx[http2]' pytest scripts/test_site_model.py -q
"""

import json
import os
import shutil
import subprocess
from pathlib import Path

import httpx
import pytest
import site_model
import survey
import typer
from typer.testing import CliRunner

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
    keyword = SITE.replace('command("post-it")', 'command(name="post-it")')
    assert site_model.commands(keyword) == site_model.commands(SITE)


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
    ("cases", "problem"),
    [
        ([], "`echo` has no case"),
        ([*CASES, {"args": ["post-it", "x"], "expect": ["would"]}], "would change the site"),
        ([{"args": ["echo", "x"], "expect": []}], "expects nothing"),
        ([{"args": ["echo", "hi"], "expect": "dish sad"}], "must be a list"),
    ],
)
def test_lint_cases(cases, problem):
    found = site_model.commands(SITE)
    assert any(problem in p for p in site_model.lint_cases(found, cases))


def test_the_template_is_rejected_until_it_is_filled_in(draft):
    shutil.copytree(site_model.TEMPLATE, draft, dirs_exist_ok=True)
    assert any("TODO" in p for p in site_model.lint(draft))


def test_lint_refuses_a_file_that_publish_would_drop(draft):
    (draft / "helper.py").write_text("")
    assert any("helper.py would not be published" in p for p in site_model.lint(draft))


def test_lint_refuses_when_secrets_cannot_be_scanned(draft, monkeypatch):
    monkeypatch.setattr(site_model.shutil, "which", lambda _: None)
    assert any("gitleaks is not installed" in p for p in site_model.lint(draft))


def test_lint_refuses_a_secret(draft):
    token = "gh" + "p_" + "a8Fk29dLqPz71XcVbN30mRtYwE5sUhJ4oG6i"
    (draft / "site.py").write_text(f'{SITE}\nTOKEN = "{token}"\n')
    assert any("gitleaks found a secret" in p for p in site_model.lint(draft))


@pytest.mark.parametrize("rest", [["echo", "--help"], ["echo", "--draft"], ["echo", "--", "-x"]])
def test_run_passes_everything_after_the_domain_to_the_site(draft, monkeypatch, rest):
    ran = []
    monkeypatch.setattr(site_model.os, "execvp", lambda _, argv: ran.append(argv))
    CliRunner().invoke(site_model.app, ["run", "--draft", "example.com", *rest])
    assert [argv[-len(rest) - 1 :] for argv in ran] == [[str(draft / "site.py"), *rest]]


def test_check_stamps_the_date_only_when_cases_pass(draft):
    site_model.check("example.com")
    assert "checked: never" not in (draft / "model.md").read_text()

    (draft / "model.md").write_text(MODEL)
    (draft / "cases.json").write_text(json.dumps([{"args": ["echo", "hi"], "expect": ["bye"]}]))
    with pytest.raises(typer.Exit):
        site_model.check("example.com")
    assert "checked: never" in (draft / "model.md").read_text()


def git(*args: str, cwd: Path) -> str:
    done = subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True, text=True)
    return done.stdout.strip()


FAKE_GH = """#!/bin/sh
case "$1 $2" in
  "pr create") echo https://github.test/pr/1 ;;
  "pr merge") git push -q origin "$(git branch --list 'site-*' --format '%(refname)'):main" ;;
  *) echo "unexpected: gh $*" >&2; exit 1 ;;
esac
"""


@pytest.fixture
def origin(draft, tmp_path, monkeypatch) -> Path:
    """The shared repo, cloned as the store, with a fake `gh` that merges by fast-forward."""
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", "/dev/null")
    monkeypatch.setenv("GIT_CONFIG_SYSTEM", "/dev/null")
    for role in ("AUTHOR", "COMMITTER"):
        monkeypatch.setenv(f"GIT_{role}_NAME", "t")
        monkeypatch.setenv(f"GIT_{role}_EMAIL", "t@example.com")
    (tmp_path / "bin").mkdir()
    (tmp_path / "bin/gh").write_text(FAKE_GH)
    (tmp_path / "bin/gh").chmod(0o755)
    monkeypatch.setenv("PATH", f"{tmp_path / 'bin'}{os.pathsep}{os.environ['PATH']}")

    repo = tmp_path / "origin"
    (repo / "sites/example.com").mkdir(parents=True)
    git("init", "-q", "-b", "main", cwd=repo)
    git("config", "receive.denyCurrentBranch", "ignore", cwd=repo)
    (repo / "sites/example.com/model.md").write_text("first")
    git("add", ".", cwd=repo)
    git("commit", "-qm", "first", cwd=repo)
    (tmp_path / "drafts/.example.com.base").write_text(git("rev-parse", "HEAD", cwd=repo))
    git("clone", "-q", str(repo), str(tmp_path / "store"), cwd=tmp_path)
    return repo


def test_publish_merges_the_draft_and_deletes_it(draft, origin):
    site_model.publish("example.com", "mine")
    assert git("show", "main:sites/example.com/site.py", cwd=origin) == SITE.strip()
    assert "checked: never" not in git("show", "main:sites/example.com/model.md", cwd=origin)
    assert not draft.exists()


def test_publish_keeps_a_change_merged_while_the_cases_ran(draft, origin, tmp_path, monkeypatch):
    def someone_else_merges(_: Path) -> None:
        (origin / "sites/example.com/model.md").write_text("someone else's change")
        git("commit", "-qam", "second", cwd=origin)
        git("fetch", "-q", cwd=tmp_path / "store")

    monkeypatch.setattr(site_model, "verify", someone_else_merges)
    with pytest.raises(typer.Exit):
        site_model.publish("example.com", "mine")
    assert git("show", "main:sites/example.com/model.md", cwd=origin) == "someone else's change"
    assert draft.exists()


def test_publish_refuses_when_the_site_changed_upstream(draft, origin, tmp_path, monkeypatch):
    (origin / "sites/example.com/model.md").write_text("someone else's change")
    git("commit", "-qam", "second", cwd=origin)

    monkeypatch.setattr(site_model, "verify", lambda _: pytest.fail("went past the check"))
    with pytest.raises(typer.Exit):
        site_model.publish("example.com", "mine")
    assert draft.exists()

    # Following the refusal's advice, `git rev-parse origin/main > marker`, gets past the check.
    marker = tmp_path / "drafts/.example.com.base"
    marker.write_text(git("rev-parse", "HEAD", cwd=origin) + "\n")

    def reached(_: Path) -> None:
        raise InterruptedError

    monkeypatch.setattr(site_model, "verify", reached)
    with pytest.raises(InterruptedError):
        site_model.publish("example.com", "mine")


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


@pytest.mark.parametrize(
    ("host", "expected"),
    [("example.com", True), ("api.example.com", True), ("evilexample.com", False), (None, False)],
)
def test_belongs(host, expected):
    assert survey.belongs(host, "example.com") is expected


def test_link_patterns_skips_a_malformed_link():
    links = ["http://[bad", "https://example.com/about"]
    assert survey.link_patterns(links, "example.com") == [
        "   1  /about  e.g. https://example.com/about"
    ]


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
    body["session"] = {"id": "nested1"}
    body["tokens"] = [{"value": "nested2"}]
    entries = [entry("https://example.com/api/list", body)] * 2
    entries.append(entry("https://analytics.test/collect", {}))
    calls = survey.data_calls({"log": {"entries": entries}}, "example.com")
    text = survey.report("https://example.com", {}, calls, ([], []))
    assert [c["times"] for c in calls] == [2]
    assert "HOT" in text and "ANY" in text
    private = ("s3cret", "hunter2", "nested1", "nested2", "Lovelace")
    assert not any(value in text for value in private)


@pytest.mark.parametrize(
    ("answer", "expected"),
    [
        (None, ["(could not be read: no answer. The site may still have rules.)"]),
        (httpx.Response(403), ["(could not be read: HTTP 403. The site may still have rules.)"]),
        (httpx.Response(404), []),
        (httpx.Response(200, text="Allow: /a\nCrawl-delay: 9"), ["Allow: /a", "Crawl-delay: 9"]),
    ],
)
def test_robots_rules(answer, expected):
    assert survey.robots_rules(answer) == expected


def test_robots_rules_says_when_it_cuts_lines():
    request = httpx.Request("GET", "https://example.com/robots.txt")
    answer = httpx.Response(200, text="Disallow: /a\n" * 43, request=request)
    assert "3 more lines" in survey.robots_rules(answer)[-1]


def test_survey_reports_a_page_that_did_not_load(monkeypatch):
    sessions = set()

    def agent_browser(argv: list[str], **_: object) -> subprocess.CompletedProcess:
        sessions.add(argv[2])
        if argv[-3:-1] == ["har", "stop"]:
            Path(argv[-1]).write_text('{"log": {"entries": []}}')
        failed = argv[3:] == ["open", "https://example.com"]
        return subprocess.CompletedProcess(argv, int(failed), "", "ERR_NAME_NOT_RESOLVED")

    monkeypatch.setattr(survey.subprocess, "run", agent_browser)
    facts, _ = survey.browse("https://example.com")
    text = survey.report("https://example.com", facts, [], ([], []))
    assert "INCOMPLETE: browser `open`: ERR_NAME_NOT_RESOLVED" in text
    assert sessions == {f"site-survey-{os.getpid()}"}  # parallel surveys must not share a browser
