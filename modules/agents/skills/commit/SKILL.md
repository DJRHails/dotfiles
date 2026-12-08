---
name: commit
description: "Read this skill before making git commits and pushing"
---

Write a Conventional Commits subject, `<type>(<scope>): <summary>`: type `feat`, `fix`, `docs`,
`refactor`, `chore`, `test` or `perf`, an optional short noun as scope, and an imperative summary of
at most 72 characters with no trailing period. Leave out secrets (`.env`, credentials, tokens) and
warn about them, and add `.claude/settings.local.json` and `.agents/settings.local.json` to
`.gitignore` instead of committing them. Then push with `git push -u origin HEAD`, but never to the
default branch: from there, first create `<github-username>/<feature-name>`.

If a push to a PR branch starts no CI, check in order: a conflicted PR
(`gh pr view <n> --json mergeable,mergeStateStatus`; `CONFLICTING` means GitHub creates no
`pull_request` runs), the workflow's `on:` branch and path filters, and only then the token (an
Actions `ghs_` token triggers no workflows; a user PAT does).
