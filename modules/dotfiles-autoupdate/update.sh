#!/usr/bin/env bash
# Daily auto-update — fast-forward pull of the dotfiles repo, moving clean
# submodules to their recorded pins, then convergence steps bootstrap couldn't
# finish (the gh-stack extension), a refresh of pi's installed extension
# packages, and on macOS a Homebrew formula upgrade (formulae only, never casks).
#
# Safe by construction: never clobbers local work (stashes and reapplies, or
# keeps the stash on conflict; skips submodules with local work), never
# merges/rebases (fast-forward only), never pushes. Scheduled once a day by
# this module's install scripts: launchd on macOS, a systemd user timer on
# Linux. Logs to $XDG_STATE_HOME/dotfiles/autoupdate.log.
set -euo pipefail

# launchd/systemd/cron hand us a minimal PATH that omits ~/.local/bin and
# Homebrew, so tools git itself needs are missing: without `glassine` on PATH
# the repo's clean filter fails with 127, `git merge --ff-only` aborts, and the
# daily pull silently reported "diverged" for a week (2026-07-28..08-04).
PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
export PATH

# Resolve the repo root from this script's own location (robust to env-less
# launchd/systemd invocation), overridable via $DOTFILES.
DOTFILES="${DOTFILES:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
LOG_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/dotfiles"
LOG="$LOG_DIR/autoupdate.log"
mkdir -p "$LOG_DIR"

log() { printf '%s %s\n' "$(date '+%Y-%m-%dT%H:%M:%S%z')" "$*" >>"$LOG"; }

# Fast-forward the dotfiles repo. Returns non-zero only for "could not even
# start"; every ordinary skip is logged and returns 0 so the pi refresh below
# still runs (the common case is an already-up-to-date tree).
update_dotfiles() {
  cd "$DOTFILES" 2>/dev/null || {
    log "ERROR: DOTFILES=$DOTFILES not found"
    return 0
  }

  local branch local_rev
  branch="$(git rev-parse --abbrev-ref HEAD)"
  if ! git rev-parse --abbrev-ref --symbolic-full-name '@{u}' >/dev/null 2>&1; then
    log "skip: $branch has no upstream"
    return 0
  fi

  # Superproject only — never let a submodule fetch failure block the daily pull.
  if ! git fetch --quiet --prune --no-recurse-submodules origin 2>>"$LOG"; then
    log "skip: fetch failed (offline?)"
    return 0
  fi

  local_rev="$(git rev-parse @)"
  if [ "$local_rev" = "$(git rev-parse '@{u}')" ]; then
    log "ok: up to date ($branch @ ${local_rev:0:8})"
    sync_submodules
    return 0
  fi

  # Local edits ride over the update on a stash. Apps write into tracked config
  # through their symlinks (Claude Code persists `/model`, pi persists
  # `defaultModel`), so "dirty" is the steady state here, and the old behaviour —
  # skip while dirty — parked the pull for 12 days on one host and 5 on another.
  # Untracked files are left in place: they don't block a fast-forward unless
  # upstream adds the same path, and that case should fail loudly below.
  local stashed=false
  if [ -n "$(git status --porcelain --untracked-files=no --ignore-submodules=all)" ]; then
    if git stash push --quiet --message "dotfiles-autoupdate $(date '+%Y-%m-%dT%H:%M:%S%z')" 2>>"$LOG"; then
      stashed=true
      log "stashed local changes before updating"
    else
      log 'skip: local changes present and the stash push failed'
      return 0
    fi
  fi

  # Fast-forward only — a diverged branch needs a human, never an auto-merge.
  local fast_forwarded=false
  if git merge --ff-only --quiet '@{u}' 2>>"$LOG"; then
    fast_forwarded=true
    log "updated: $branch ${local_rev:0:8} -> $(git rev-parse --short @)"
  elif git merge-base --is-ancestor @ '@{u}'; then
    log "ERROR: $branch is behind upstream but the fast-forward FAILED (see errors above)"
  else
    log "skip: $branch diverged from upstream — needs a manual pull"
  fi

  # An `&&` one-liner here would make the function return 1 whenever no stash
  # was taken, and `set -e` then kills the script before the steps below it: on
  # 2026-08-05 two clean-tree fast-forwards (13:13, 13:27) silently skipped the
  # pi package refresh entirely. Every early return above is a deliberate 0.
  if [ "$stashed" = true ]; then
    restore_stash
  fi
  if [ "$fast_forwarded" = true ]; then
    sync_submodules
  fi
}

# Follow bumped submodule pins where that is safe — clean, detached worktrees
# only; anything else is skipped with the reason logged. The logic lives in
# sync-submodules.sh, shared with the manual `dotfiles::update`. Never fatal:
# a failure here must not cost the steps after the pull.
sync_submodules() {
  local script line
  script="$(dirname "${BASH_SOURCE[0]}")/sync-submodules.sh"
  while IFS= read -r line; do
    log "$line"
  done < <(bash "$script" "$DOTFILES" 2>>"$LOG" ||
    echo "ERROR: submodule sync failed (see errors above)")
}

# Reapply the stash taken above — but only when it applies cleanly.
#
# `git stash pop` on a conflict leaves conflict MARKERS in tracked files and
# drops nothing, which is how a settings.json full of `<<<<<<< Updated upstream`
# reached a running agent and broke it (2026-08-04). So dry-run the patch first
# with `git apply --check`, which touches nothing, and only pop when it passes.
# A stash that would conflict is kept — named in the log — for a human to
# resolve, and the tree is left clean at the new HEAD.
restore_stash() {
  local patch
  patch="$(mktemp)"

  if ! git stash show --patch --no-color stash@'{0}' > "$patch" 2>>"$LOG"; then
    rm -f "$patch"
    log "WARNING: could not read the stash back; local changes kept in stash@{0}"
    return 0
  fi

  if ! [ -s "$patch" ]; then
    rm -f "$patch"
    git stash drop --quiet 2>>"$LOG"
    log "stash was empty; dropped"
    return 0
  fi

  if ! git apply --check "$patch" 2>>"$LOG"; then
    rm -f "$patch"
    log "WARNING: local changes CONFLICT with the update — kept in stash@{0}, reapply with: cd $DOTFILES && git stash pop"
    return 0
  fi
  rm -f "$patch"

  if git stash pop --quiet 2>>"$LOG"; then
    log "reapplied local changes"
  else
    log "WARNING: reapplying local changes failed; they are kept in stash@{0}"
  fi
}

# Re-decrypt any glassine-managed file left as ciphertext in the working tree.
#
# Encrypted-at-rest files (see .gitattributes) are plaintext in the worktree and
# ciphertext in git, and the smudge filter is what keeps that true. Several
# ordinary operations write the raw blob instead: resolving a merge or stash
# conflict by hand, `git checkout --ours/--theirs`, or any checkout that ran
# while glassine was off PATH. The result is a file whose content is a sops
# envelope while git still considers the tree clean — so nothing flags it and
# nothing repairs it, and the damage outlives the operation that caused it.
#
# That is not hypothetical: a stash-conflict cleanup on 2026-08-04 left two
# skills as ciphertext, and they stayed unreadable for a week. The only symptom
# was agents reporting "description is required", which names neither the file
# nor the cause. `restore_stash` above now prevents that particular conflict,
# but every other path to a raw-blob write is still open, so detect and repair
# the state rather than chase each cause.
#
# `glassine init` is idempotent (it writes .sops.yaml only when absent) and its
# refresh loop re-smudges exactly these files, so run it daily and log only a
# real repair.
# It also restores the filter config when that has gone missing, which is the
# more dangerous half. `filter.glassine.*` lives in .git/config — untracked, so
# never cloned and easily lost. While .gitattributes still says filter=glassine,
# git has no filter to run and stages managed files as PLAINTEXT, secrets and
# all; only the pre-commit hook stands in the way, and that is local state too.
# So gate on the tracked .gitattributes, never on the config: the config being
# absent is the very state worth repairing, and gating on it would skip exactly
# the repo that needs this most. A repo with no glassine rule is still left
# alone, which is the property the gate is for.
repair_glassine_worktree() {
  command -v glassine >/dev/null 2>&1 || return 0
  cd "$DOTFILES" 2>/dev/null || return 0
  git grep -q 'filter=glassine' -- '*.gitattributes' 2>/dev/null || return 0

  local had_filter=true out repaired
  git config --get filter.glassine.clean >/dev/null 2>&1 || had_filter=false

  if ! out="$(glassine init 2>&1)"; then
    log "WARNING: glassine init failed; managed files may still be ciphertext in the worktree"
    # init dies before writing any filter config (its sops check runs first),
    # so a missing config stays missing — name the dangerous half, not just
    # the cosmetic one.
    [ "$had_filter" = true ] ||
      log "WARNING: the glassine filter config is still missing — git stages managed files as PLAINTEXT until glassine init succeeds"
    return 0
  fi

  # Loud, because until this ran the repo would have committed plaintext.
  [ "$had_filter" = true ] ||
    log "restored the missing glassine filter config — managed files were staging as plaintext"

  repaired="$(printf '%s\n' "$out" | grep 'decrypted .* file' || true)"
  [ -n "$repaired" ] || return 0
  log "repaired unsmudged files: ${repaired#glassine: }"
}

# Refresh pi's installed extension packages.
#
# Why this exists: `pi install git:…` clones into ~/.pi/agent/git/… once and
# nothing ever re-pulls it, so a host silently runs whatever the code looked
# like on install day. That cost a long debugging session on 2026-07-25 — a
# 10-day-stale pi-interactive-subagents clone was missing a merged zellij
# pane-id fix, and the symptom (subagents dying with no output) looked for all
# the world like a provider/model bug.
#
# `pi update <source>` fetches and resets that clone to origin/HEAD. Scoped to
# the sources listed in settings.json, deliberately NOT bare `pi update`: that
# also self-updates the globally-installed pi, which can need sudo and should
# stay a deliberate human action rather than a background surprise.
refresh_pi_packages() {
  command -v pi >/dev/null 2>&1 || return 0
  command -v jq >/dev/null 2>&1 || {
    log "pi: skip — jq not installed"
    return 0
  }

  local settings="$DOTFILES/modules/pi/settings.json"
  [ -f "$settings" ] || {
    log "pi: skip — no $settings"
    return 0
  }

  local source
  while IFS= read -r source; do
    [ -n "$source" ] || continue
    if pi update "$source" >>"$LOG" 2>&1; then
      log "pi: refreshed $source"
    else
      log "pi: FAILED to refresh $source"
    fi
  done < <(jq -r '.packages[]? // empty' "$settings")
}

# brew with every prompt switched off: NONINTERACTIVE is brew's own "never ask"
# switch, stdin is closed so nothing can wait on a terminal that isn't there, and
# HOMEBREW_NO_AUTO_UPDATE stops each call re-running the `brew update` that
# upgrade_homebrew has already done once.
brew_batch() {
  NONINTERACTIVE=1 HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_ENV_HINTS=1 brew "$@" </dev/null
}

# Upgrade Homebrew formulae (macOS only — Linux hosts get their packages from
# apt, and a linuxbrew there is not ours to drive). Without this, CLI tools only
# move when someone remembers to run `brew upgrade`, so hosts drift apart for
# months.
#
# Formulae only, deliberately NOT casks: a cask upgrade replaces an app bundle,
# which can quit the running GUI app — the terminal hosting every session among
# them — and some casks need sudo, which would hang or fail unattended. The casks
# that matter mostly self-update anyway. Pinned formulae (`brew pin`) are skipped
# by `brew upgrade` itself, so pinning is the way to hold one back.
#
# The upgraded set is `brew outdated` before minus after, so pinned formulae and
# ones that failed to build are never reported as upgraded. Every failure path
# returns 0 and the cleanup still runs: a broken formula must not cost the steps
# after it.
upgrade_homebrew() {
  [ "$(uname -s)" = Darwin ] || return 0
  command -v brew >/dev/null 2>&1 || return 0

  if ! brew_batch update --quiet >>"$LOG" 2>&1; then
    log "brew: update FAILED (offline?); upgrading against the existing index"
  fi

  # `brew upgrade` carries on past a formula that fails and exits 1 at the end,
  # so the diff runs whatever its status; an unreadable `after` claims nothing.
  local before after upgraded upgrade_ok=1
  before="$(brew_batch outdated --formula --quiet 2>>"$LOG")" || before=""
  if ! brew_batch upgrade --formula >>"$LOG" 2>&1; then
    upgrade_ok=0
    log "brew: FAILED to upgrade formulae (see errors above)"
  fi
  after="$(brew_batch outdated --formula --quiet 2>>"$LOG")" || after="$before"
  upgraded="$(comm -23 <(sort <<<"$before") <(sort <<<"$after") | xargs)"
  if [ -n "$upgraded" ]; then
    log "brew: upgraded $upgraded"
  elif ((upgrade_ok)); then
    log "brew: formulae up to date"
  fi

  if ! brew_batch cleanup >>"$LOG" 2>&1; then
    log "brew: cleanup FAILED (see errors above)"
  fi
}

# Keep the Socket Firewall binary current. Socket drops support for old sfw
# releases, so a stale binary eventually stops filtering — a firewall that
# silently rots is worse than none, because it still *looks* installed. Only
# the ~/.local/bin copy the sfw module installs is touched (user-writable, so
# this timer can replace it without sudo). Every failure path returns 0: an
# offline host or a GitHub hiccup must not block the steps around it.
ensure_sfw_fresh() {
  local bin="$HOME/.local/bin/sfw" api tag cur os arch tmp rc
  [ -x "$bin" ] || return 0

  # Buffer the API response before matching — piping curl straight into
  # `grep -m1` makes grep close the pipe on the first match and curl die
  # with SIGPIPE (same trap as install::release_binary).
  api="$(curl -fsSL --max-time 15 \
    https://api.github.com/repos/SocketDev/sfw-free/releases/latest 2>/dev/null)" || true
  tag="$(printf '%s' "$api" | grep -m1 '"tag_name"' |
    sed -E 's/.*"tag_name":[[:space:]]*"([^"]+)".*/\1/')" || true
  [ -n "$tag" ] || {
    log "sfw: release check failed (offline?)"
    return 0
  }

  # grep -o, not a sed substitution: sed prints its input unchanged when the
  # pattern misses, and the garbage $cur would re-download the binary nightly
  # forever while logging "updated".
  cur="$("$bin" --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+(\.[0-9]+)*' | head -1)" || true
  [ -n "$cur" ] || log "sfw: cannot parse current version, refreshing"
  [ "$cur" = "${tag#v}" ] && return 0

  case "$(uname -s)" in Darwin) os="macos" ;; *) os="linux" ;; esac
  case "$(uname -m)" in
    aarch64 | arm64) arch="arm64" ;;
    x86_64 | amd64) arch="x86_64" ;;
    *)
      # install.sh refuses these arches, but a hand-installed binary passes
      # the -x gate above — never replace it with an x86_64 one.
      log "sfw: unsupported architecture $(uname -m), not refreshing"
      return 0
      ;;
  esac
  # Same-directory temp file so the mv below is an atomic rename — a
  # concurrent sfw invocation must never exec a half-written binary. Guarded:
  # unlike /tmp, this directory can be unwritable (or the disk full), and a
  # bare failing assignment under set -e would kill the whole update run.
  tmp="$(mktemp "${bin}.XXXXXX")" || {
    log "sfw: FAILED to create temp file beside $bin, not refreshing"
    return 0
  }
  if curl -fsSL --max-time 300 -o "$tmp" \
    "https://github.com/SocketDev/sfw-free/releases/download/${tag}/sfw-free-${os}-${arch}"; then
    # Prove the download runs before it replaces the live firewall: a 200
    # with wrong content (captive portal, renamed asset) must not brick sfw
    # while logging success.
    chmod 0755 "$tmp"
    if "$tmp" --version > /dev/null 2>&1 && mv -f "$tmp" "$bin"; then
      log "sfw: updated ${cur:-?} -> ${tag#v}"
    else
      log "sfw: FAILED to update to ${tag#v} (downloaded file is not a working sfw)"
    fi
  else
    rc=$?
    log "sfw: FAILED to update to ${tag#v} (curl exit $rc)"
  fi
  rm -f "$tmp"
}

# Keep the gantry CLI in step with the deployed control plane. It is a uv
# tool, and the original installs came from a local checkout directory — a
# receipt shape that can never self-update: `uv tool upgrade` just re-reads
# whatever commit that working tree happens to sit at, so the CLI tracks
# nothing (taffy ran a 16-minor-versions-stale CLI until a missing subcommand
# gave it away, 2026-08-17). Drift is judged against the version the prod
# control plane reports at /health — one curl a day on an up-to-date host —
# and a drifted install is replaced from origin/main, which also rewrites the
# receipt to the git source so the local checkout stops mattering. gantry
# deploys straight off main on every push, so main IS the released version.
# Every failure path returns 0: offline hosts must not block the steps around
# it.
gantry_tool_version() {
  uv tool list 2>/dev/null | grep -m1 '^gantry ' |
    grep -oE '[0-9]+\.[0-9]+(\.[0-9]+)*' | head -1
}

ensure_gantry_cli_fresh() {
  command -v uv >/dev/null 2>&1 || return 0

  local cur prod new
  cur="$(gantry_tool_version)" || true
  # Not installed as a uv tool on this host — never install fresh here; that
  # stays a deliberate human action (the token still needs wiring by hand).
  [ -n "$cur" ] || return 0

  prod="$(curl -fsSL --max-time 15 https://gantry.hails.info/health 2>/dev/null |
    grep -oE '"version"[[:space:]]*:[[:space:]]*"[^"]+"' | cut -d'"' -f4)" || true
  prod="${prod%%+*}"
  [ -n "$prod" ] || {
    log "gantry: version check failed (offline?)"
    return 0
  }
  [ "$cur" = "$prod" ] && return 0

  # --force replaces the receipt whatever its current source (the first run
  # migrates a checkout-directory install to the git source). The ssh URL is
  # deliberate: https needs a per-host credential helper, and bonbon's gh
  # helper serves nothing in the timer's non-interactive environment ("could
  # not read Username", 2026-08-23) — while every gantry host has a working
  # agent-less GitHub key, the same path the daily pi refresh already proves.
  if uv tool install --force 'git+ssh://git@github.com/DJRHails/gantry@main' >>"$LOG" 2>&1; then
    new="$(gantry_tool_version)" || true
    log "gantry: updated $cur -> ${new:-?} (prod is $prod)"
  else
    log "gantry: FAILED to update $cur -> $prod (see errors above)"
  fi
}

# Keep glassine current. modules/git/setup.sh installs it once into ~/.local/bin and never
# again, so hosts drift: one was still on 0.7.0 when 0.9.0 was current (2026-12-03), which
# matters now that glassine defaults to post-quantum recipients. glassine ships from main with
# no releases, so compare the installed script to main's and replace it when they differ.
# Only the ~/.local/bin copy is managed here; a glassine installed elsewhere (brew, an image)
# is left alone. Every failure path returns 0 so an offline host doesn't block later steps.
ensure_glassine_fresh() {
  local bin="$HOME/.local/bin/glassine" tmp old new
  [ -x "$bin" ] || return 0
  tmp="$(mktemp)" || return 0
  if ! curl -fsSL --max-time 30 -o "$tmp" \
    https://raw.githubusercontent.com/DJRHails/glassine/main/glassine 2>>"$LOG"; then
    log "glassine: update check failed (offline?)"
    rm -f "$tmp"
    return 0
  fi
  if cmp -s "$tmp" "$bin"; then
    rm -f "$tmp"
    return 0
  fi
  if ! bash -n "$tmp" 2>>"$LOG"; then
    log "glassine: downloaded script does not parse; keeping the installed one"
    rm -f "$tmp"
    return 0
  fi
  old="$("$bin" version 2>/dev/null)" || true
  if ! install -m 0755 "$tmp" "$bin" 2>>"$LOG"; then
    log "glassine: FAILED to install the update over $bin (see errors above); keeping ${old:-?}"
    rm -f "$tmp"
    return 0
  fi
  rm -f "$tmp"
  new="$("$bin" version 2>/dev/null)" || true
  log "glassine: updated ${old:-?} -> ${new:-?}"
}

# Make sure this host has a post-quantum age identity for glassine/sops. glassine repos are
# moving to age1pq1 (ML-KEM-768 hybrid) recipients only, so a host without one can no longer
# decrypt them. The script is idempotent: it creates the identity once and afterwards only
# prints the public recipient. Log the recipient when it is new, so it can be allowed in repos.
ensure_pq_age_identity() {
  local script="$DOTFILES/modules/git/pq-age-identity.sh" recipient
  [ -f "$script" ] || return 0
  [ "${DOTFILES_NO_PQ_IDENTITY:-}" = 1 ] && return 0
  if ! recipient="$(bash "$script" 2>>"$LOG")"; then
    log "pq-age-identity: FAILED (see errors above)"
    return 0
  fi
  local marker="$HOME/.local/state/dotfiles/pq-age-recipient"
  [ "$(cat "$marker" 2>/dev/null)" = "$recipient" ] && return 0
  mkdir -p "$(dirname "$marker")"
  printf '%s\n' "$recipient" >"$marker"
  log "pq-age-identity: this host's recipient is $recipient — run 'glassine allow' with it in each repo it should read"
}

# Keep ~/.gitconfig.github-ssh in step with this host's GitHub SSH key. The
# tracked gitconfig only *includes* that file (see modules/git/gitconfig): the
# HTTPS -> SSH rewrite belongs on hosts whose ssh config has a Host entry for
# github.com (github::set_ssh_key writes one), and must not exist on headless
# workers, which push over HTTPS with a token. Running this daily migrates
# hosts that were provisioned before the rewrite moved out of the tracked
# gitconfig, and converges the file's content if a later commit changes it.
# The generated content must stay byte-identical to setup_github_ssh_rewrite
# in modules/git/setup.sh.
ensure_github_ssh_rewrite() {
  local rewrite="$HOME/.gitconfig.github-ssh" desired
  if grep -qsiE '^[[:space:]]*Host[[:space:]]+([^#]*[[:space:]])?github\.com([[:space:]]|$)' \
    "$HOME/.ssh/config"; then
    desired=$(printf '%s\n' \
      '# Generated by the dotfiles git module (modules/git/setup.sh; ensured daily' \
      '# by modules/dotfiles-autoupdate/update.sh): this host has an authorised' \
      '# GitHub SSH key ("Host github.com" in ~/.ssh/config), so HTTPS remotes' \
      '# rewrite to SSH. See the include comment in modules/git/gitconfig.' \
      '[url "git@github.com:"]' \
      '	insteadOf = https://github.com/')
    if [ ! -f "$rewrite" ] || [ "$(cat "$rewrite")" != "$desired" ]; then
      printf '%s\n' "$desired" >"$rewrite"
      log "wrote $rewrite (host has a GitHub SSH key)"
    fi
  fi
}

# Install the gh-stack extension where bootstrap couldn't. modules/git/setup.sh
# warns-and-skips it when gh is missing or unauthenticated at bootstrap time
# (extension installs clone through the API), on the promise that the daily
# autoupdate converges the host once gh is logged in — this function keeps
# that promise.
ensure_gh_stack() {
  command -v gh >/dev/null 2>&1 || return 0
  gh extension list 2>/dev/null | grep -q 'github/gh-stack' && return 0
  if ! gh auth status >/dev/null 2>&1; then
    log "gh-stack: skip — gh not authenticated"
    return 0
  fi
  if gh extension install github/gh-stack >>"$LOG" 2>&1; then
    log "gh-stack: installed"
  else
    log "gh-stack: FAILED to install (see errors above)"
  fi
}

update_dotfiles
ensure_glassine_fresh
ensure_pq_age_identity
repair_glassine_worktree
ensure_sfw_fresh
ensure_gantry_cli_fresh
ensure_github_ssh_rewrite
ensure_gh_stack
refresh_pi_packages
upgrade_homebrew
