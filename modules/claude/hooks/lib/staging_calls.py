"""List the ``git add`` / ``git commit`` calls in a shell command, for check-encryption.sh.

Usage: staging_calls.py <cwd>   (the command on stdin)

Prints one line per call: the directory it runs in, the verb, then its arguments, tab-separated.
A command such as ``cd repo && git -C sub add x && git commit`` holds two calls in two places, so
the hook cannot learn either from how the command starts.
"""

from __future__ import annotations

import os
import sys
from itertools import groupby

from shell_walk import split_segments, strip_wrappers, tokenize

# git's own options that take their value as the next word, ahead of the verb.
_GIT_VALUE_OPTS = frozenset({"-c", "--git-dir", "--work-tree", "--namespace"})


def staging_calls(command: str, cwd: str) -> list[list[str]]:
    """``[directory, verb, *arguments]`` for each add or commit in ``command``."""
    calls: list[list[str]] = []
    outer: list[str] = []  # the directory each open subshell started in: its `cd` ends with it
    for is_paren, run in groupby(tokenize(command), key=lambda token: token in {"(", ")"}):
        if is_paren:
            for paren in run:
                if paren == "(":
                    outer.append(cwd)
                elif outer:
                    cwd = outer.pop()
            continue
        for segment in split_segments(list(run)):
            words = strip_wrappers(segment)
            if words[:1] == ["cd"] and len(words) > 1:
                cwd = os.path.join(cwd, os.path.expanduser(words[-1]))
            elif words and os.path.basename(words[0]) == "git":
                calls.extend(_staging_call(words, cwd))
    return calls


def _staging_call(words: list[str], directory: str) -> list[list[str]]:
    """The one call a ``git`` command makes, or none if its verb is not add or commit."""
    index = 1
    while index < len(words) and words[index].startswith("-"):
        if words[index] == "-C" and index + 1 < len(words):
            directory = os.path.join(directory, os.path.expanduser(words[index + 1]))
        index += 2 if words[index] == "-C" or words[index] in _GIT_VALUE_OPTS else 1
    if words[index : index + 1] in (["add"], ["commit"]):
        return [[directory, *words[index:]]]
    return []


if __name__ == "__main__":
    for call in staging_calls(sys.stdin.read(), sys.argv[1]):
        print("\t".join(call))
