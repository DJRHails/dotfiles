"""Offline tests for site_model.py and survey.py: nothing here touches a website or GitHub.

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
BLOCKED_MODEL = MODEL.replace("checked: never", "access: blocked\nchecked: never")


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


@pytest.mark.parametrize(
    ("args", "code", "expected"),
    [
        (["find", "example.com"], 0, "example.com: It refuses automated access"),
        (["list"], 0, "example.com: blocked"),
        (["run", "example.com", "echo", "hi"], 1, "Alternatives: site_model.py find example.com"),
    ],
)
def test_reading_a_blocked_site(draft, monkeypatch, args, code, expected):
    (draft / "model.md").write_text(BLOCKED_MODEL)
    (draft / "site.py").unlink()
    monkeypatch.setattr(site_model, "sync", lambda: draft.parent)
    result = CliRunner().invoke(site_model.app, args)
    assert result.exit_code == code
    assert expected in result.output
    assert "Run them with" not in result.output


def test_a_blocked_site_needs_only_its_model(draft):
    (draft / "model.md").write_text(BLOCKED_MODEL)
    assert any("site.py should go" in p for p in site_model.lint(draft))
    (draft / "site.py").unlink()
    (draft / "cases.json").unlink()
    site_model.check("example.com")
    text = (draft / "model.md").read_text()
    assert "checked: never" not in text
    assert "no commands" in site_model.age_note(text)


def test_check_stamps_the_date_only_when_cases_pass(draft):
    site_model.check("example.com")
    assert "checked: never" not in (draft / "model.md").read_text()

    (draft / "model.md").write_text(MODEL)
    (draft / "cases.json").write_text(json.dumps([{"args": ["echo", "hi"], "expect": ["bye"]}]))
    with pytest.raises(typer.Exit):
        site_model.check("example.com")
    assert "checked: never" in (draft / "model.md").read_text()


def git(*args: str, cwd: Path) -> str:
    env = os.environ | {"GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_SYSTEM": "/dev/null"}
    who = ["-c", "user.name=t", "-c", "user.email=t@example.com"]
    done = subprocess.run(["git", *who, *args], cwd=cwd, env=env, check=True, capture_output=True)
    return done.stdout.decode().strip()


def test_publish_puts_several_sites_in_one_pr(draft, tmp_path, monkeypatch):
    for key in ("GIT_CONFIG_GLOBAL", "GIT_CONFIG_SYSTEM"):
        monkeypatch.setenv(key, "/dev/null")
    for role in ("AUTHOR", "COMMITTER"):
        monkeypatch.setenv(f"GIT_{role}_NAME", "t")
        monkeypatch.setenv(f"GIT_{role}_EMAIL", "t@example.com")
    origin = tmp_path / "origin"
    shutil.copytree(draft, origin / "sites/example.com")
    git("init", "-q", "-b", "main", cwd=origin)
    git("add", ".", cwd=origin)
    git("commit", "-qm", "first", cwd=origin)
    git("clone", "-q", str(origin), str(tmp_path / "store"), cwd=tmp_path)
    shutil.copytree(draft, draft.parent / "other.org")
    for name in ("example.com", "other.org"):
        (draft.parent / f".{name}.base").write_text(git("rev-parse", "HEAD", cwd=origin))
    (draft / "model.md").write_text(BLOCKED_MODEL)  # a working site that became blocked
    (draft / "site.py").unlink()
    (draft / "cases.json").unlink()
    bodies = []
    real_sh = site_model.sh

    def sh(*args, cwd=None):
        if args[:3] == ("gh", "pr", "create"):
            bodies.append(args[args.index("--body") + 1])
            return args[args.index("--head") + 1]
        if args[:3] == ("gh", "pr", "merge"):
            return git("merge", "-q", args[3], cwd=origin)
        return real_sh(*args, cwd=cwd)

    monkeypatch.setattr(site_model, "sh", sh)
    site_model.publish(["example.com", "www.example.com", "other.org"], "mine")

    published = git("ls-tree", "-r", "--name-only", "main", "sites", cwd=origin).split()
    assert published == [
        "sites/example.com/model.md",
        "sites/other.org/cases.json",
        "sites/other.org/model.md",
        "sites/other.org/site.py",
    ]
    [body] = bodies
    assert body.count("- example.com: blocked, so nothing to run") == 1
    assert "- other.org: every case passed live" in body
    assert list(draft.parent.iterdir()) == []


def test_publish_refuses_when_the_site_changed_upstream(draft, tmp_path, monkeypatch):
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
        site_model.publish(["example.com"], "mine")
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


@pytest.mark.parametrize(
    ("robots", "barred"),
    [
        ("User-agent: *\nDisallow: /", True),
        ("User-agent: *\nDisallow: /*", True),
        ("User-agent: *\nDisallow: /private", False),
        ("User-agent: Claude-User\nDisallow: /search", True),
        ("User-agent: *\nDisallow: /*?q=", True),
        ("User-agent: *\nDisallow: /search$", False),
        ("User-agent: *\nDisallow: /\nAllow: /search", False),
        ("User-agent: *\nDisallow: /\nAllow: /wiki/", True),
        ("User-agent: *\nDisallow: /\nAllow: /", False),
        ("User-agent: ClaudeBot\nDisallow: /\n\nUser-agent: *\nDisallow:", False),
        ("User-agent: GPTBot\nUser-agent: Claude-User\nDisallow: /", True),
        ("User-agent: *\nDisallow: /\n\nUser-agent: Claude-User\nAllow: /", False),
        ("User-agent: Claude-Code # tools\nDisallow: /", True),
    ],
)
def test_barred_as(robots, barred):
    assert bool(survey.barred_as(robots, "https://example.com/search?q=cats")) is barred


@pytest.mark.parametrize(
    ("rule", "path", "barred"),
    [
        ("/caf%C3%A9", "/café", True),
        ("/café", "/caf%c3%a9", True),
        ("/private", "/%70rivate", True),
        ("/private", "/open/../private", True),
        ("/a/b", "/a%2Fb", False),
    ],
)
def test_barred_as_compares_paths_as_requested(rule, path, barred):
    robots = f"User-agent: *\nDisallow: {rule}"
    assert bool(survey.barred_as(robots, f"https://example.com{path}")) is barred


@pytest.fixture
def requested(monkeypatch) -> list[str]:
    """Paths asked of a fake site whose robots.txt bars /private and /api/."""
    paths = []

    def answer(request: httpx.Request) -> httpx.Response:
        paths.append(request.url.path)
        robots = request.url.path == "/robots.txt"
        text = "User-agent: Claude-User\nDisallow: /private\nDisallow: /api/" if robots else "{}"
        return httpx.Response(200, text=text)

    transport = httpx.MockTransport(answer)
    client = httpx.AsyncClient
    monkeypatch.setattr(survey.httpx, "get", httpx.Client(transport=transport).get)
    monkeypatch.setattr(
        survey.httpx, "AsyncClient", lambda **options: client(**options, transport=transport)
    )
    return paths


def test_survey_stops_before_fetching_a_barred_page(requested, monkeypatch, capsys):
    monkeypatch.setattr(survey, "browse", lambda _: pytest.fail("opened a barred page"))
    with pytest.raises(typer.Exit):
        survey.main("https://example.com/private", None)
    assert requested == ["/robots.txt"]
    assert "BARS US from https://example.com/private (as claude-user)" in capsys.readouterr().out


def test_survey_does_not_retry_barred_requests(requested, monkeypatch, capsys):
    def entry(path: str) -> dict:
        content = {"mimeType": "application/json", "text": "{}"}
        return {
            "request": {"method": "GET", "url": f"https://example.com{path}"},
            "response": {"status": 200, "content": content},
        }

    trace = {"log": {"entries": [entry("/api/list"), entry("/data.json")]}}
    monkeypatch.setattr(survey, "browse", lambda _: ({}, trace))
    survey.main("https://example.com/", None)
    assert "/data.json" in requested
    assert not [path for path in requested if path.startswith("/api/")]
    assert "not tried: robots.txt bars it" in capsys.readouterr().out


@pytest.mark.parametrize(
    ("status", "text", "expected"),
    [
        (200, "", ("", "")),
        (200, "\ufeffUser-agent: *", ("User-agent: *", "")),
        (404, "nope", ("", "does not exist, so it bars nothing")),
        (503, "busy", ("", "could not be read (HTTP 503)")),
    ],
)
def test_read_robots_tells_a_missing_file_from_a_failure(monkeypatch, status, text, expected):
    monkeypatch.setattr(survey.httpx, "get", lambda *_, **__: httpx.Response(status, text=text))
    assert survey.read_robots("https://example.com/x") == expected
