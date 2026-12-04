"""Inventory tracked instructions and documentation at a repository revision."""

import argparse
import csv
import posixpath
import subprocess
import sys
from pathlib import Path, PurePosixPath
from typing import NamedTuple


class Blob(NamedTuple):
    mode: str
    oid: str
    size: int


def git(repo: Path, *args: str) -> bytes:
    return subprocess.check_output(["git", "-C", str(repo), *args])


def inventory(repo: Path, ref: str) -> dict[str, Blob]:
    tree = (
        git(repo, "rev-parse", "--verify", "--end-of-options", f"{ref}^{{tree}}").decode().strip()
    )
    files = {}
    for record in git(repo, "ls-tree", "--full-tree", "-rlz", tree).split(b"\0"):
        if not record:
            continue
        metadata, raw_path = record.split(b"\t", 1)
        mode, kind, oid, size = metadata.decode().split()
        if kind == "blob":
            files[raw_path.decode(errors="surrogateescape")] = Blob(mode, oid, int(size))
    return files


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
        or path.startswith((".claude/rules/", ".cursor/rules/", ".github/instructions/"))
        or path == ".github/copilot-instructions.md"
    ):
        return "rule"
    if file.suffix.lower() in {".md", ".mdx", ".rst", ".adoc", ".org", ".markdown"}:
        return "reference"
    return ""


def resolve_alias(repo: Path, path: str, files: dict[str, Blob]) -> tuple[str, int | str]:
    original = path
    seen = set()
    while path in files and files[path].mode == "120000" and path not in seen:
        seen.add(path)
        target = git(repo, "cat-file", "blob", files[path].oid).decode(errors="surrogateescape")
        path = posixpath.normpath(posixpath.join(posixpath.dirname(path), target))
    if path in files and path not in seen:
        return (path if path != original else ""), files[path].size
    return "unresolved", ""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", type=Path)
    parser.add_argument("--ref", default="HEAD")
    parser.add_argument("--root-only", action="store_true", help="list only root instruction files")
    args = parser.parse_args()
    files = inventory(args.repo, args.ref)
    output = csv.writer(sys.stdout)
    output.writerow(("path", "kind", "blob_bytes", "alias_target", "effective_bytes"))
    for path, blob in files.items():
        kind = category(path)
        if not kind or (args.root_only and (kind != "instructions" or "/" in path)):
            continue
        target, size = resolve_alias(args.repo, path, files)
        output.writerow((path, kind, blob.size, target, size))


if __name__ == "__main__":
    main()
