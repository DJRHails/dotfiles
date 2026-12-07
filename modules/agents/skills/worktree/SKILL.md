---
name: worktree
description: 'Manage git worktrees — setup, cleanup, and recovery. Use when the user asks to clean up, prune, create, or sync worktrees, create worktrees for open PRs, or create a worktree — and whenever a git command inside a worktree fails with "fatal: not a git repository ... .git/worktrees/<name>" (dangling worktree; recover in place, do not delete it). Also load proactively when the session starts inside a worktree (working directory contains .data/worktrees/).'
---

# Worktrees

Create worktrees with `bash ~/.claude/skills/worktree/scripts/worktree-create.sh <branch>...`,
passing every branch in one call: it checks out each branch (or creates it from `origin/HEAD`,
not local `HEAD`) under `.data/worktrees/<branch, / replaced by ->`, copy-on-write copies
`node_modules` and untracked config such as `.env` and `.envrc` from the main checkout, and clones
main's checked-out submodules against main's objects, so hooks work without `--no-verify`.
Show one table of branch, path, PR and action (Remove, Create or Keep) and get the user's
confirmation, then remove with `git worktree remove --force <path>` (offering
`git branch -d`) and create the missing ones in a single script call.

If every git command in a worktree fails with
`fatal: not a git repository: …/.git/worktrees/<name>`, its admin dir was lost while its files
survived (on gantry, every container rebuild does this): rebuild the admin dir in place rather than
deleting and re-adding the worktree.
