---
name: github-actions
description: "Conventions for GitHub Actions workflow YAML in DJRHails repos — self-hosted taffy runners by default (GitHub-hosted minutes are billed), the fork guard for public repos, hermetic tooling because the runner has no sudo, and the cases that deliberately stay hosted. READ THIS BEFORE writing or editing any file under .github/workflows/, adding a job, changing runs-on, adding a CI step that installs a tool, or provisioning a runner."
---

# GitHub Actions conventions

Jobs run on taffy's self-hosted pool, because GitHub-hosted minutes are billed and silent drift back
to them is the failure this guards against. Copy one of these `runs-on` forms exactly, as a folded
`>-` block with every continuation line at the same indent; first, a private repo:

```yaml
    runs-on: >-
      ${{ vars.CI_FALLBACK == 'true'
      && 'ubuntu-latest'
      || fromJSON('["self-hosted", "linux", "x64", "taffy"]') }}
```

A public repo whose workflow has a `pull_request` trigger adds a fork guard, so a fork PR never
reaches taffy:

```yaml
    runs-on: >-
      ${{ ((github.event_name == 'pull_request'
      && github.event.pull_request.head.repo.full_name != github.repository)
      || vars.CI_FALLBACK == 'true')
      && 'ubuntu-latest'
      || fromJSON('["self-hosted", "linux", "x64", "taffy"]') }}
```

The guard is defence in depth, because a fork PR runs its own copy of the workflow; the real control
is the repo's fork-PR approval policy, so set it before pointing a `pull_request` job at the pool:
`gh api -X PUT repos/DJRHails/<repo>/actions/permissions/fork-pr-contributor-approval -f approval_policy=all_external_contributors`.
Keep `== 'true'` so an unset variable means self-hosted, never add a `github.run_attempt > 1` escape
to hosted, and give every job `timeout-minutes`.

Stay on GitHub-hosted runners only with a comment on the job saying why: the job runs untrusted
code, holds a publishing credential (a PyPI token, even short-lived OIDC), needs macOS or Windows,
or produces output pinned to the runner image. Never write secrets to `$HOME`, which persists across
jobs and repos on the pool: write them under `$RUNNER_TEMP` and pass them in through `env:` rather
than interpolating `${{ secrets.X }}` into a script. The pool has no sudo and no `uv`, `go`, `pipx`,
`cargo`, `bun` or `actionlint`, so provision tools in the workflow: a SHA-pinned `setup-*` action,
`uvx <tool>@<version>`, or a pinned binary in `$RUNNER_TEMP/bin` checked against a recorded sha256.

`fatal: could not read Username for 'https://github.com'` on an unauthenticated fetch is GitHub
throttling the pool's shared IP, not a lost credential: re-run it, since the pool's credential
helper answers for public repos (a private git source needs its own credential through `env:`). A
new repo's first taffy job queues for up to ~10 minutes until a cron registers runners for it; don't
set `CI_FALLBACK=true` to bridge that, since the fallback is an operator's call and only gantry,
decal and hails.info are on the watcher that flips it. Bigger pools go in
`modules/ci-runners/runners.conf`, applied by the operator with `provision.sh` on taffy, and prod
deploy jobs keep their `[self-hosted, linux, deploy]` labels.
