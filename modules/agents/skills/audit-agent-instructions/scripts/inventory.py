"""Inventory tracked instructions and documentation at a repository revision."""

import argparse
import csv
import subprocess
import sys
from collections import deque
from pathlib import Path, PurePosixPath
from typing import NamedTuple

MAX_SYMLINKS = 40


class TreeEntry(NamedTuple):
    mode: str
    oid: str
    size: int | None


def git(repo: Path, *args: str) -> bytes:
    return subprocess.check_output(["git", "-C", str(repo), *args])


def inventory(repo: Path, ref: str) -> dict[str, TreeEntry]:
    tree = (
        git(repo, "rev-parse", "--verify", "--end-of-options", f"{ref}^{{tree}}")
        .decode()
        .strip()
    )
    entries = {}
    for record in git(repo, "ls-tree", "--full-tree", "-rltz", tree).split(b"\0"):
        if not record:
            continue
        metadata, raw_path = record.split(b"\t", 1)
        mode, kind, oid, size = metadata.decode().split()
        if kind in {"blob", "tree"}:
            path = raw_path.decode(errors="surrogateescape")
            entries[path] = TreeEntry(mode, oid, int(size) if kind == "blob" else None)
    return entries


def category(path: str) -> str:
    file = PurePosixPath(path)
    if file.name in {
        "AGENTS.md",
        "AGENTS.override.md",
        "CLAUDE.md",
        "CLAUDE.local.md",
        "GEMINI.md",
    }:
        return "instructions"
    if file.name == "SKILL.md":
        return "skill"
    if (
        file.name == ".cursorrules"
        or file.suffix == ".mdc"
        or path.startswith(
            (".claude/rules/", ".cursor/rules/", ".github/instructions/")
        )
        or path == ".github/copilot-instructions.md"
    ):
        return "rule"
    if file.suffix.lower() in {".md", ".mdx", ".rst", ".adoc", ".org", ".markdown"}:
        return "reference"
    return ""


def resolve_alias(
    repo: Path, path: str, entries: dict[str, TreeEntry]
) -> tuple[str, int | str]:
    remaining = deque(path.split("/"))
    directory: list[str] = []
    followed = 0
    while remaining:
        component = remaining.popleft()
        if component in {"", "."}:
            continue
        if component == "..":
            if not directory:
                break
            directory.pop()
            continue

        candidate = "/".join([*directory, component])
        entry = entries.get(candidate)
        if entry is None:
            break
        if entry.size is None:
            directory.append(component)
            continue
        if entry.mode == "120000":
            if followed == MAX_SYMLINKS:
                break
            followed += 1
            target = git(repo, "cat-file", "blob", entry.oid).decode(
                errors="surrogateescape"
            )
            if not target or target.startswith("/"):
                break
            # Expand the link before interpreting the rest of the path, including any "..".
            remaining.extendleft(reversed(target.split("/")))
            continue
        if not remaining:
            return candidate, entry.size
        break
    return "unresolved", ""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", type=Path)
    parser.add_argument("--ref", default="HEAD")
    parser.add_argument(
        "--root-only", action="store_true", help="list only root instruction files"
    )
    args = parser.parse_args()
    entries = inventory(args.repo, args.ref)
    output = csv.writer(sys.stdout)
    output.writerow(("path", "kind", "blob_bytes", "alias_target", "effective_bytes"))
    for path, blob in entries.items():
        if blob.size is None:
            continue
        kind = category(path)
        if not kind or (args.root_only and (kind != "instructions" or "/" in path)):
            continue
        target, size = "", blob.size
        if blob.mode == "120000":
            target, size = resolve_alias(args.repo, path, entries)
        output.writerow((path, kind, blob.size, target, size))


if __name__ == "__main__":
    main()
