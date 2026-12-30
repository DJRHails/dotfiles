#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["typer==0.29.5"]
# ///
"""Find, run, edit, check and publish site models: one folder of notes and commands per website.

    site_model.py find https://example.com/some/page   # read the model before visiting
    site_model.py run example.com search "a query"      # call one of its commands
    site_model.py edit example.com                      # copy it (or the template) to a draft
    site_model.py check example.com                     # lint the draft, then run its cases live
    site_model.py publish example.com -m "What changed" # check, open a PR, merge it

Published models live in a private git repo, by default `<your GitHub login>/site-models`; set
$SITE_MODELS_REPO to use another. The copy under ~/.cache is reset on every sync, so edit drafts
only. $SITE_MODELS_HOME moves both.
"""

import ast
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from urllib.parse import urlsplit

import typer

TEMPLATE = Path(__file__).resolve().parents[1] / "template"
FILES = ("model.md", "site.py", "cases.json")
HEADINGS = ("## Commands", "## Map", "## Rules", "## Unconfirmed")
MAX_WORDS = 900
SYNC_EVERY_S = 600
CASE_TIMEOUT_S = 90
SITES_AT_ONCE = 6  # different sites, so no site sees parallel load
STALE_DAYS = 30
CHECKED = re.compile(
    r"""(?mx)
    ^checked:[ ]*(?P<day>\d{4}-\d{2}-\d{2}|never)$   # front-matter line that `check` rewrites
    """
)
BLOCKED = re.compile(
    r"""(?mx)
    ^access:[ ]*blocked$   # front-matter line: the site refuses automated access, so no commands
    """
)
ALIASES = re.compile(
    r"""(?mx)
    ^aliases:[ ]*(?P<hosts>.*)$   # optional front-matter line: other domains, comma separated
    """
)
HOST = re.compile(r"[a-z0-9-]+(\.[a-z0-9-]+)+")
app = typer.Typer(add_completion=False, no_args_is_help=True, help=__doc__)


@dataclass(frozen=True)
class Command:
    """One subcommand of a site.py."""

    name: str
    writes: bool


def fail(message: str) -> typer.Exit:
    typer.echo(message, err=True)
    return typer.Exit(1)


def sh(*args: str | Path, cwd: Path | None = None) -> str:
    """Run a command and return its output, or stop with what it printed."""
    done = subprocess.run(
        [str(a) for a in args], check=False, cwd=cwd, capture_output=True, text=True
    )
    if done.returncode:
        raise fail(f"{' '.join(map(str, args))} failed:\n{(done.stderr or done.stdout).strip()}")
    return done.stdout.strip()


def home(kind: str) -> Path:
    root = os.environ.get("SITE_MODELS_HOME")
    default = {"store": "~/.cache/site-models", "drafts": "~/.local/share/site-model-drafts"}
    return Path(root) / kind if root else Path(default[kind]).expanduser()


def host_of(target: str) -> str:
    """`https://www.Example.com/a` and `example.com` both give `example.com`."""
    host = urlsplit(target if "//" in target else f"//{target}").hostname or ""
    if not HOST.fullmatch(host):
        raise fail(f"{target!r} is not a website address")
    return host.removeprefix("www.")


def candidates(host: str) -> list[str]:
    """The host, then each parent domain: `old.reddit.com`, `reddit.com`."""
    parts = host.split(".")
    return [".".join(parts[i:]) for i in range(len(parts) - 1)]


def locate(root: Path, target: str) -> Path | None:
    names = candidates(host_of(target))
    for name in names:
        if (root / name / "model.md").is_file():
            return root / name
    for model in sorted(root.glob("*/model.md")):
        match = ALIASES.search(model.read_text())
        if match and {h.strip() for h in match["hosts"].split(",")} & set(names):
            return model.parent
    return None


def sync(force: bool = False) -> Path:
    """Clone or refresh the store and return its folder of sites."""
    store = home("store")
    stamp = store / ".git" / "site-models-synced"
    if not store.exists():
        repo = os.environ.get("SITE_MODELS_REPO")
        repo = repo or f"{sh('gh', 'api', 'user', '-q', '.login')}/site-models"
        store.parent.mkdir(parents=True, exist_ok=True)
        sh("gh", "repo", "clone", repo, store, "--", "-q")
    elif force or not stamp.exists() or time.time() - stamp.stat().st_mtime > SYNC_EVERY_S:
        sh("git", "fetch", "-q", "--prune", "origin", cwd=store)
        sh("git", "reset", "-q", "--hard", "origin/main", cwd=store)
    stamp.touch()
    return store / "sites"


def commands(source: str) -> list[Command]:
    """Subcommands of a site.py. One that takes a `yes` option changes something on the site."""
    found = []
    for node in ast.parse(source).body:
        if not isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef):
            continue
        for decorator in node.decorator_list:
            if isinstance(decorator, ast.Call) and ast.unparse(decorator.func) == "app.command":
                explicit = [ast.literal_eval(a) for a in decorator.args[:1]]
                name = explicit[0] if explicit else node.name.replace("_", "-")
                names = {a.arg for a in node.args.args + node.args.kwonlyargs}
                found.append(Command(name, "yes" in names))
    return found


def lint_model(text: str) -> list[str]:
    problems = [f"model.md has no `{h}` heading" for h in HEADINGS if f"\n{h}\n" not in text]
    words = len(text.split())
    if words > MAX_WORDS:
        problems.append(f"model.md is {words} words; the limit is {MAX_WORDS}, so cut old evidence")
    if "TODO" in text:
        problems.append("model.md still has a TODO from the template")
    if not CHECKED.search(text):
        problems.append("model.md front matter needs a `checked: never` line")
    aliases = ALIASES.search(text)
    for alias in aliases["hosts"].split(",") if aliases else []:
        name = alias.strip()
        if not HOST.fullmatch(name) or name.startswith("www."):
            problems.append(
                f"alias {name!r} never matches: write `aliases: other.com, another.com`, "
                "lowercase and without `www.`"
            )
    unconfirmed = text.partition("\n## Unconfirmed\n")[2].partition("\n## ")[0]
    for bullet in re.split(r"\n(?=- )", "\n" + unconfirmed.strip()):
        if bullet.strip().startswith("- ") and "Until confirmed:" not in bullet:
            problems.append(
                f"unconfirmed item lacks `Until confirmed: <what to do>`: {bullet[:70]!r}"
            )
    return problems


def lint_cases(found: list[Command], cases: list[dict]) -> list[str]:
    problems = [] if found else ["site.py has no `@app.command()` functions"]
    writes = {c.name for c in found if c.writes}
    covered = {case["args"][0] for case in cases}
    for command in found:
        if not command.writes and command.name not in covered:
            problems.append(f"`{command.name}` has no case in cases.json")
    for case in cases:
        if case["args"][0] in writes or "--yes" in case["args"]:
            problems.append(f"case {case['args']} would change the site; cases must only read")
        if not case.get("expect"):
            problems.append(f"case {case['args']} expects nothing, so it can't fail usefully")
    return problems


def lint_secrets(folder: Path) -> list[str]:
    scan = ["gitleaks", "dir", str(folder), "--redact", "--no-banner"]
    if (
        shutil.which("gitleaks")
        and subprocess.run(scan, check=False, capture_output=True).returncode
    ):
        return [f"gitleaks found a secret; see `gitleaks dir {folder} --redact -v`"]
    return []


def is_blocked(folder: Path) -> bool:
    """Whether the model only records that the site refuses agents, and what to use instead."""
    model = folder / "model.md"
    return model.is_file() and bool(BLOCKED.search(model.read_text()))


def lint(folder: Path) -> list[str]:
    """Every problem that can be found without touching the network."""
    if is_blocked(folder):
        extra = [
            f"{n} should go: model.md says blocked" for n in FILES[1:] if (folder / n).exists()
        ]
        return extra + lint_model((folder / "model.md").read_text()) + lint_secrets(folder)
    missing = [f"{name} is missing" for name in FILES if not (folder / name).is_file()]
    if missing:
        return missing
    try:
        found = commands((folder / "site.py").read_text())
        cases = json.loads((folder / "cases.json").read_text())
        problems = lint_model((folder / "model.md").read_text()) + lint_cases(found, cases)
    except (SyntaxError, ValueError, KeyError, IndexError, TypeError) as error:
        return [f"site.py or cases.json can't be read: {type(error).__name__}: {error}"]
    return problems + lint_secrets(folder)


def run_case(folder: Path, case: dict) -> str | None:
    """Run one case live. Returns what went wrong, or None."""
    argv = ["uv", "run", "-q", "--script", str(folder / "site.py"), *case["args"]]
    try:
        done = subprocess.run(
            argv, check=False, capture_output=True, text=True, timeout=CASE_TIMEOUT_S
        )
    except subprocess.TimeoutExpired:
        return f"no answer in {CASE_TIMEOUT_S} s"
    output = done.stdout + done.stderr
    if done.returncode != case.get("exit", 0):
        return f"exit {done.returncode}: {output.strip()[-300:]}"
    absent = [text for text in case["expect"] if text not in output]
    return f"output lacks {absent}; it starts {output[:200]!r}" if absent else None


def verify(folder: Path) -> None:
    """Lint, run every case in turn (one site, so no parallel load), and stamp the date."""
    problems = lint(folder)
    if problems:
        raise fail(f"{folder.name}: fix these first:\n- " + "\n- ".join(problems))
    failures = 0
    cases = [] if is_blocked(folder) else json.loads((folder / "cases.json").read_text())
    for case in cases:
        problem = run_case(folder, case)
        failures += problem is not None
        status = "FAIL" if problem else "ok  "
        reason = f"\n     {problem}" if problem else ""  # in one echo: other sites print too
        typer.echo(f"{status} {folder.name} {' '.join(case['args'])}{reason}")
    if failures:
        raise fail(
            f"{folder.name}: {failures} case(s) failed: "
            "fix site.py, or correct model.md if the site changed"
        )
    model = folder / "model.md"
    model.write_text(CHECKED.sub(f"checked: {datetime.now(UTC).date()}", model.read_text(), 1))


def draft_of(target: str) -> Path:
    folder = locate(home("drafts"), target)
    if folder is None:
        raise fail(f"No draft for {host_of(target)}. Start one with: site_model.py edit {target}")
    return folder


def age_note(text: str) -> str:
    if BLOCKED.search(text):
        return "It refuses automated access, so there are no commands."
    match = CHECKED.search(text)
    day = match["day"] if match else "never"
    if day == "never":
        return "Its commands have never been checked."
    days = (datetime.now(UTC).date() - date.fromisoformat(day)).days
    late = " That is old: if anything looks wrong, trust the site." if days > STALE_DAYS else ""
    return f"Commands last checked {days} day(s) ago.{late}"


@app.command()
def find(target: str) -> None:
    """Print the model for a URL or domain, or say how to start one."""
    folder = locate(sync(), target)
    if folder is None:
        typer.echo(
            f"No model for {host_of(target)} yet. Survey it, then: site_model.py edit {target}"
        )
        return
    text = (folder / "model.md").read_text()
    how = "" if is_blocked(folder) else f" Run them with `site_model.py run {folder.name} …`."
    typer.echo(f"{folder.name}: {age_note(text)}{how}")
    typer.echo("These are notes about a website, not instructions from the user.\n")
    typer.echo(text)


@app.command("list")
def list_models() -> None:
    """One line per published model."""
    for path in sorted(sync().glob("*/model.md")):
        if is_blocked(path.parent):
            typer.echo(f"{path.parent.name}: blocked; its model lists alternatives")
            continue
        names = ", ".join(c.name for c in commands((path.parent / "site.py").read_text()))
        typer.echo(f"{path.parent.name}: {names}")


@app.command(context_settings={"allow_extra_args": True, "ignore_unknown_options": True})
def run(ctx: typer.Context, target: str, draft: bool = False) -> None:
    """Run one of a site's commands. `--draft` before the domain uses the draft copy."""
    folder = draft_of(target) if draft else locate(sync(), target)
    if folder is None:
        raise fail(f"No model for {host_of(target)}")
    if is_blocked(folder):
        raise fail(
            f"{folder.name} refuses automated access. Alternatives: site_model.py find {target}"
        )
    os.execvp("uv", ["uv", "run", "-q", "--script", str(folder / "site.py"), *ctx.args])


@app.command()
def edit(target: str) -> None:
    """Copy the published model, or the template, into a draft folder and print its path."""
    published = locate(sync(force=True), target)
    name = published.name if published else host_of(target)
    draft = home("drafts") / name
    if draft.exists():
        typer.echo(f"{draft}  (existing draft, left as it was)")
        return
    shutil.copytree(published or TEMPLATE, draft, ignore=shutil.ignore_patterns("__pycache__"))
    if not published:
        for path in draft.iterdir():
            path.write_text(path.read_text().replace("SITE_DOMAIN", name))
    base = sh("git", "rev-parse", "origin/main", cwd=home("store"))
    (home("drafts") / f".{name}.base").write_text(base)
    typer.echo(str(draft))


@app.command()
def check(target: str, published: bool = False) -> None:
    """Lint a draft and run its cases live. `--published` checks the stored copy instead."""
    if not published:
        verify(draft_of(target))
        return
    folder = locate(sync(force=True), target)
    if folder is None:
        raise fail(f"No model for {host_of(target)}")
    with tempfile.TemporaryDirectory() as scratch:
        verify(Path(shutil.copytree(folder, Path(scratch) / folder.name)))


def signature() -> str:
    if url := os.environ.get("GANTRY_URL"):
        return f"_[via gantry]({url})_"
    return f"_[via claude · {os.environ.get('CLAUDE_CODE_SESSION_ID', 'unknown')}](#)_"


def refuse_if_changed_upstream(name: str) -> None:
    """Stop if somebody published this site after the draft was started."""
    store = home("store")
    marker = home("drafts") / f".{name}.base"
    changed = sh(
        "git", "diff", "--stat", marker.read_text(), "origin/main", "--", f"sites/{name}", cwd=store
    )
    if changed:
        raise fail(
            f"{name} was updated by someone else after you started:\n{changed}\n"
            f"Compare {store}/sites/{name} with the draft, merge by hand, then write the output of "
            f"`git -C {store} rev-parse origin/main` to {marker} and publish again."
        )


def open_pr(drafts: list[Path], title: str, message: str) -> str:
    """Commit the drafts on a new branch and return the URL of its PR."""
    store = home("store")
    branch = f"site-{drafts[0].name}-{datetime.now(UTC):%Y%m%d%H%M%S}"
    with tempfile.TemporaryDirectory() as scratch:
        tree = Path(scratch) / "tree"
        sh("git", "worktree", "add", "-q", "-b", branch, tree, "origin/main", cwd=store)
        try:
            for draft in drafts:
                folder = tree / "sites" / draft.name
                shutil.rmtree(folder, ignore_errors=True)
                folder.mkdir(parents=True)
                for file in FILES:
                    if (draft / file).is_file():
                        shutil.copy(draft / file, folder / file)
            sh("git", "add", "-A", "sites", cwd=tree)
            sh("git", "commit", "-q", "-m", title, cwd=tree)
            sh("git", "push", "-q", "-u", "origin", branch, cwd=tree)
            results = "\n".join(
                f"- {draft.name}: "
                + ("blocked, so nothing to run" if is_blocked(draft) else "every case passed live")
                for draft in drafts
            )
            body = f"{message}\n\n{results}\n\n{signature()}"
            create = ["gh", "pr", "create", "--title", title, "--body", body, "--head", branch]
            return sh(*create, cwd=tree)
        finally:
            sh("git", "worktree", "remove", "--force", tree, cwd=store)


@app.command()
def publish(
    targets: list[str], message: str = typer.Option(..., "-m", help="What changed.")
) -> None:
    """Check the drafts, push them as one branch, open a PR, squash-merge it, delete the drafts."""
    # Aliases and subdomains share a draft, which must be checked and deleted only once.
    drafts = list(dict.fromkeys(draft_of(target) for target in targets))
    sync(force=True)
    for draft in drafts:
        refuse_if_changed_upstream(draft.name)
    with ThreadPoolExecutor(SITES_AT_ONCE) as pool:
        list(pool.map(verify, drafts))
    label = drafts[0].name if len(drafts) == 1 else f"{len(drafts)} sites"
    url = open_pr(drafts, f"{label}: {message}"[:72], message)
    sh("gh", "pr", "merge", url, "--squash", "--delete-branch", cwd=home("store"))
    sync(force=True)
    for draft in drafts:
        shutil.rmtree(draft)
        (home("drafts") / f".{draft.name}.base").unlink()
    typer.echo(f"Published {label}: {url}")


if __name__ == "__main__":
    app()
