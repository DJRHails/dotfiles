#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["httpx[http2]==0.29.0", "typer==0.29.5"]
# ///
"""Survey a website before writing its model: what it offers agents, and what its pages call.

    survey.py https://example.com/search?q=cats        # load it in a browser and summarise
    survey.py https://example.com --har trace.har      # summarise a recording you made by hand

It reads robots.txt first, and stops there if the page is barred to us.
It reports robots.txt rules, guides written for agents, feeds, links grouped by pattern, forms,
and the JSON requests behind the page, with a note of which ones answer plain HTTP without a
browser. Header values, cookies and response bodies are never printed, and request-body fields
with private-looking names are masked. The recording holds them,
so it is made in a temporary folder and deleted.
"""

import asyncio
import json
import os
import re
import subprocess
import tempfile
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, quote, urljoin, urlsplit

import httpx
import typer

AGENT_GUIDES = (
    "/llms.txt",
    "/agents.md",
    "/api/SKILL.md",
    "/openapi.json",
    "/.well-known/mcp.json",
)
USER_AGENT = "Mozilla/5.0 (compatible; site-survey)"
OUR_NAMES = ("claude-code", "claude-user")  # user-requested fetches; ClaudeBot is the crawler
BROWSER_TIMEOUT_S = 45
NOISE = re.compile(
    r"""(?ix)
    analytics | telemetry | metrics | sentry | doubleclick | googletagmanager
    | datadog | segment\.io | /collect\b | beacon | recaptcha | cookielaw
    """
)
VARIABLE = re.compile(
    r"""(?x)
    \d+                               # a number
    | [0-9a-f]{8}-[0-9a-f-]{27}       # a UUID
    | (?=[^\s]*\d)[A-Za-z0-9_-]{12,}  # a long token holding a digit
    | [^/]*-[^/]*-[^/]*               # a slug of three words or more
    """
)
PRIVATE = re.compile(
    r"""(?ix)
    pass | token | secret | auth(?!or) | csrf | xsrf | session | cookie | mail | phone | (^|_|api)key
    """
)
MANY_SIBLINGS = 4  # this many links differing only in their last part are one kind of page
PAGE_FACTS = """JSON.stringify({
  title: document.title,
  links: [...document.querySelectorAll('a[href]')].map(a => a.href).slice(0, 1500),
  feeds: [...document.querySelectorAll('link[rel=alternate][type]')].map(l => l.type + ' ' + l.href),
  forms: [...document.forms].map(f => ({action: f.action, method: f.method,
    fields: [...f.elements].map(e => e.name).filter(Boolean)})),
  embedded: [...document.querySelectorAll('script[type*=json]')].map(s => s.id || s.type)
})"""


def pattern(path: str) -> str:
    """`/posts/8XHBaugB5S3r27MG9/some-long-title` becomes `/posts/{}/{}`."""
    return "/".join("{}" if VARIABLE.fullmatch(part) else part for part in path.split("/"))


def shape(value: Any, depth: int = 2) -> Any:
    """Keys and types of a JSON value, without its contents."""
    if isinstance(value, dict):
        if depth == 0:
            return "{…}"
        return {k: shape(v, depth - 1) for k, v in list(value.items())[:15]}
    if isinstance(value, list):
        return [shape(value[0], depth - 1), f"×{len(value)}"] if value and depth else ["…"]
    return type(value).__name__


def sample(value: Any, name: str = "") -> Any:
    """A request body with its constants kept, and anything that looks private masked."""
    if isinstance(value, dict):
        return {k: sample(v, k) for k, v in list(value.items())[:15]}
    if isinstance(value, list):
        return [sample(v, name) for v in value[:2]]
    if PRIVATE.search(name) or (isinstance(value, str) and len(value) > 60):
        return f"<{type(value).__name__}>"
    return value


def parsed(text: str | None) -> Any:
    try:
        return json.loads(text or "")
    except ValueError:
        return None


def data_calls(har: dict[str, Any], site: str) -> list[dict[str, Any]]:
    """The distinct JSON requests in a recording, first-party ones first."""
    calls: dict[tuple[str, str, str], dict[str, Any]] = {}
    for entry in har["log"]["entries"]:
        request, response = entry["request"], entry["response"]
        content = response.get("content", {})
        url = urlsplit(request["url"])
        if "json" not in content.get("mimeType", "") or NOISE.search(request["url"]):
            continue
        body = parsed(request.get("postData", {}).get("text"))
        operation = body.get("operationName") if isinstance(body, dict) else None
        key = (request["method"], f"{url.scheme}://{url.netloc}{pattern(url.path)}", str(operation))
        call = calls.setdefault(
            key,
            {
                "request": f"{key[0]} {key[1]}",
                "status": response["status"],
                "first_party": (url.hostname or "").endswith(site),
                "query": sorted({name for name, _ in parse_qsl(url.query)}),
                "body": sample(body) if body is not None else None,
                "returns": shape(parsed(content.get("text"))),
                "url": request["url"],
                "times": 0,
            },
        )
        call["times"] += 1
        if operation:
            call["operation"] = operation
    return sorted(calls.values(), key=lambda c: (not c["first_party"], -c["times"]))


def link_patterns(links: list[str], site: str) -> list[str]:
    seen: Counter[str] = Counter()
    example: dict[str, str] = defaultdict(str)
    for link in links:
        url = urlsplit(link)
        if (url.hostname or "").endswith(site):
            seen[pattern(url.path)] += 1
            example[pattern(url.path)] = link.split("#")[0]
    parents = Counter(path.rpartition("/")[0] for path in seen)
    for path in [p for p in seen if parents[p.rpartition("/")[0]] >= MANY_SIBLINGS]:
        parent = path.rpartition("/")[0]
        if parent and path != f"{parent}/{{}}":
            seen[f"{parent}/{{}}"] += seen.pop(path)
            example[f"{parent}/{{}}"] = example[path]
    return [f"{n:4d}  {path or '/'}  e.g. {example[path]}" for path, n in seen.most_common(25)]


def browse(url: str) -> tuple[dict[str, Any], dict[str, Any]]:
    """Load the page in a fresh headless browser. Returns the page's facts and the recording."""

    def browser(*args: str) -> str:
        argv = ["agent-browser", "--session", f"site-survey-{os.getpid()}", *args]
        try:
            done = subprocess.run(
                argv, check=False, capture_output=True, text=True, timeout=BROWSER_TIMEOUT_S
            )
        except subprocess.TimeoutExpired:
            return ""  # a page that never goes quiet still has a recording worth reading
        return done.stdout

    with tempfile.TemporaryDirectory() as scratch:
        trace = Path(scratch) / "trace.har"
        try:
            browser("open", "about:blank")
            browser("network", "har", "start")
            browser("open", url)
            browser("wait", "--load", "networkidle")
            facts = parsed(parsed(browser("eval", PAGE_FACTS)) or "") or {}
            browser("network", "har", "stop", str(trace))
        finally:
            browser("close")
        if not trace.exists():
            raise typer.BadParameter(f"the browser recorded nothing for {url}")
        return facts, json.loads(trace.read_text())


async def plain_http(url: str, calls: list[dict[str, Any]], rules: str) -> list[str]:
    """What the site answers without a browser, skipping what its robots.txt rules bar."""
    findings: list[str] = []
    async with httpx.AsyncClient(
        http2=True, follow_redirects=True, timeout=20, headers={"user-agent": USER_AGENT}
    ) as client:

        async def get(target: str) -> httpx.Response | None:
            try:
                return await client.get(target)
            except httpx.HTTPError:
                return None

        gets = []
        for call in [c for c in calls if c["first_party"] and c["request"].startswith("GET ")][:6]:
            same_host = urlsplit(call["url"]).netloc == urlsplit(url).netloc
            if same_host and barred_as(rules, call["url"]):
                call["plain_http"] = "not tried: robots.txt bars it"
            else:
                gets.append(call)
        guides = [urljoin(url, p) for p in AGENT_GUIDES if not barred_as(rules, urljoin(url, p))]
        targets = [url, *guides, *(c["url"] for c in gets)]
        page, *rest = await asyncio.gather(*(get(t) for t in targets))
    findings.append(f"the page itself: {page.status_code if page else 'no answer'}")
    for target, answer in zip(guides, rest, strict=False):
        is_page = answer is not None and "text/html" in answer.headers.get("content-type", "")
        if answer is not None and answer.status_code == 200 and not is_page:
            findings.append(f"guide for agents: {target}")
    for call, answer in zip(gets, rest[len(guides) :], strict=True):
        call["plain_http"] = answer.status_code if answer else "no answer"
    return findings


def robots_lines(rules: str) -> list[str]:
    """The lines of robots.txt worth showing."""
    wanted = re.compile(
        r"""(?ix)
        \s*(?: user-agent | allow | disallow | crawl-delay | sitemap | \# )
        """
    )
    return [line for line in rules.splitlines() if wanted.match(line)][:40]


def read_robots(url: str) -> tuple[str, str]:
    """The site's robots.txt, and a note if there is none or it could not be read."""
    try:
        answer = httpx.get(
            urljoin(url, "/robots.txt"),
            follow_redirects=True,
            timeout=20,
            headers={"user-agent": USER_AGENT},
        )
    except httpx.HTTPError as error:
        return "", f"could not be read ({type(error).__name__})"
    if answer.status_code == 200:
        return answer.text.removeprefix("\ufeff"), ""  # a byte-order mark would hide line one
    if answer.status_code in (404, 410):
        return "", "does not exist, so it bars nothing"
    return "", f"could not be read (HTTP {answer.status_code})"


def robots_groups(text: str) -> list[tuple[set[str], list[tuple[str, str]]]]:
    """Each group's user agents and its (allow or disallow, path) rules."""
    groups: list[tuple[set[str], list[tuple[str, str]]]] = [(set(), [])]
    for line in text.splitlines():
        key, _, value = line.partition("#")[0].partition(":")
        key, value = key.strip().lower(), value.strip()
        if key == "user-agent":
            if groups[-1][1]:
                groups.append((set(), []))
            groups[-1][0].add(value.lower())
        elif key in ("allow", "disallow"):
            groups[-1][1].append((key, value))
    return groups


def same_encoding(path: str) -> str:
    """The path with one spelling per character, so `/%70rivate` and `/private` compare equal."""

    def spell(match: re.Match[str]) -> str:
        character = chr(int(match["hex"], 16))
        plain = character.isascii() and (character.isalnum() or character in "-._~")
        return character if plain else match[0].upper()

    return re.sub(r"%(?P<hex>[0-9A-Fa-f]{2})", spell, quote(path, safe="%/:?#[]@!$&'()*+,;="))


def rule_matches(rule: str, path: str) -> bool:
    """Whether a robots.txt path covers this one. `*` is any text and a final `$` is the end."""
    body = ".*".join(re.escape(part) for part in rule.removesuffix("$").split("*"))
    return bool(rule) and re.match(body + (r"\Z" if rule.endswith("$") else ""), path) is not None


def barred_as(text: str, url: str) -> list[str]:
    """The names robots.txt bars from this URL: our own if it lists any, else `*`.

    The longest matching rule wins, and `allow` wins a tie (RFC 9309).
    """
    path = same_encoding(httpx.URL(url).raw_path.decode())
    groups = robots_groups(text)
    named = [name for name in OUR_NAMES if any(name in agents for agents, _ in groups)]
    barred = []
    for name in named or ["*"]:
        group_rules = [rule for agents, group in groups if name in agents for rule in group]
        rules = [(kind, same_encoding(rule)) for kind, rule in group_rules]
        matches = [(len(rule), kind == "allow") for kind, rule in rules if rule_matches(rule, path)]
        if matches and not max(matches)[1]:
            barred.append(name)
    return barred


def report(url: str, facts: dict[str, Any], calls: list[dict], http: tuple[list, list]) -> str:
    findings, robots = http
    parts = [f"# Survey of {url}", f"Title: {facts.get('title', 'unknown')}", "", "## Plain HTTP"]
    parts += [f"- {finding}" for finding in findings]
    parts += ["", "## robots.txt", *(robots or ["(none)"]), "", "## JSON requests behind the page"]
    for call in calls[:25]:
        parts.append(f"- {call['request']}  → {call['status']}")
        for field in ("operation", "query", "body", "returns", "plain_http"):
            if call.get(field):
                parts.append(f"    {field}: {json.dumps(call[field], ensure_ascii=False)[:600]}")
    site = (urlsplit(url).hostname or "").removeprefix("www.")
    parts += ["", "## Links", *link_patterns(facts.get("links", []), site), "", "## Forms"]
    parts += [json.dumps(form) for form in facts.get("forms", [])] or ["(none)"]
    parts += ["", "## Feeds and embedded data"]
    return "\n".join(parts + facts.get("feeds", []) + sorted(set(facts.get("embedded", []))))


def main(url: str, har: Path | None = typer.Option(None, help="Use this recording.")) -> None:  # noqa: B008
    """Survey one page of a site. Run it on two or three kinds of page to see the whole shape."""
    if urlsplit(url).scheme not in ("http", "https"):
        raise typer.BadParameter("give a full http(s) URL")
    rules, note = read_robots(url)
    if names := barred_as(rules, url):
        shown = "\n".join(robots_lines(rules))
        typer.echo(f"Not surveyed: robots.txt BARS US from {url} (as {', '.join(names)})\n{shown}")
        raise typer.Exit(1)
    facts, trace = ({}, json.loads(har.read_text())) if har else browse(url)
    calls = data_calls(trace, (urlsplit(url).hostname or "").removeprefix("www."))
    findings = asyncio.run(plain_http(url, calls, rules))
    findings.append(f"robots.txt {note or 'does not bar us from this page'}")
    typer.echo(report(url, facts, calls, (findings, robots_lines(rules))))


if __name__ == "__main__":
    typer.run(main)
