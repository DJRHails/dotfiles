#!/usr/bin/env bash
# Behavior suite for modules/gpu-vm/scripts/idle-check.sh.
# Self-contained: `bash tests/gpu-idle-check.test.sh`. Exits non-zero on failure.
#
# idle-check terminates pods, so "I could not look" must never read as "idle". It once relied
# on `ss` alone: on macOS, which has none, every pod with a live session counted as idle.
set -u

# config.sh may declare an associative array; macOS ships bash 3.2 as /bin/bash.
if [ "${BASH_VERSINFO:-0}" -lt 4 ]; then
  for candidate in /opt/homebrew/bin/bash /usr/local/bin/bash; do
    if [ -x "$candidate" ]; then
      exec "$candidate" "${BASH_SOURCE[0]}" "$@"
    fi
  done
  echo "SKIP gpu-idle-check: needs bash 4+, found only ${BASH_VERSION:-?}" >&2
  exit 0
fi

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
work="$(mktemp -d)"
trap 'find "$work" -depth -delete' EXIT

fails=0
check() {
  if [[ $2 == "$3" ]]; then
    printf 'ok   %s\n' "$1"
  else
    printf 'FAIL %s: expected [%s] got [%s]\n' "$1" "$2" "$3"
    fails=$((fails + 1))
  fi
}

# The script runs from a copy, so its config and state stay in the sandbox.
scripts="$work/scripts"
state="$work/state"
mkdir -p "$scripts" "$state"
cp "$repo_root"/modules/gpu-vm/scripts/{idle-check.sh,lib.sh} "$scripts/"
# IDLE_TIMEOUT=0: a pod counted as idle is terminated on the same run.
cat >"$scripts/config.sh" <<CONFIG
STATE_DIR="$state"
RUNPOD_API_KEY=test
IDLE_TIMEOUT=0
BOOT_TIMEOUT=300
CONFIG

# PATH holds only these, so the host's own ss or netstat cannot answer. The script appends the
# sbin directories to PATH for netstat; the stubs come first, and a case that needs a tool to be
# absent is skipped on a host that has it there.
bin="$work/bin"
mkdir -p "$bin"
for tool in bash dirname basename mkdir cat cut date wc mv rm grep awk jq; do
  path="$(type -P "$tool")" || {
    echo "SKIP gpu-idle-check: $tool not on PATH" >&2
    exit 0
  }
  ln -s "$path" "$bin/$tool"
done

stub() {
  printf '#!%s\n%s\n' "$bin/bash" "$2" >"$bin/$1"
  chmod +x "$bin/$1"
}

stub curl "case \"\$*\" in
  *DELETE*) echo deleted >>'$work/deleted' ;;
  *) echo '{\"publicIp\":\"192.0.2.7\",\"portMappings\":{\"22\":40022},\"desiredStatus\":\"RUNNING\"}' ;;
esac"

run_check() {
  rm -f "$work/deleted" "$state"/idle/*.idle
  echo pod1 >"$state/4090.pod"
  PATH="$bin" "$bin/bash" "$scripts/idle-check.sh" >/dev/null 2>&1
  [[ -e "$work/deleted" ]] && echo terminated || echo kept
}

in_sbin() { [[ -x /usr/sbin/$1 || -x /sbin/$1 ]]; }

stub ss 'echo "0 0 10.0.0.2:51000 192.0.2.7:40022"'
check "ss: live session keeps the pod" "kept" "$(run_check)"
stub ss 'echo "Recv-Q Send-Q Local Address:Port Peer Address:Port"'
check "ss: no session terminates the pod" "terminated" "$(run_check)"
stub ss 'exit 1'
check "ss: a failed listing keeps the pod" "kept" "$(run_check)"
rm -f "$bin/ss"

if in_sbin ss; then
  echo "SKIP cases without ss: this host has one in an sbin directory"
else
  stub netstat 'echo "tcp4 0 0 10.0.0.2.51000 192.0.2.7.40022 ESTABLISHED"'
  check "netstat (macOS form): live session keeps the pod" "kept" "$(run_check)"
  stub netstat 'echo "tcp 0 0 10.0.0.2:51000 192.0.2.7:40022 ESTABLISHED"'
  check "netstat (Linux form): live session keeps the pod" "kept" "$(run_check)"
  stub netstat 'echo "tcp4 0 0 10.0.0.2.51000 192.0.2.7.40022 TIME_WAIT"'
  check "netstat: no session terminates the pod" "terminated" "$(run_check)"
  stub netstat 'exit 1'
  check "netstat: a failed listing keeps the pod" "kept" "$(run_check)"
  rm -f "$bin/netstat"
  if in_sbin netstat; then
    echo "SKIP neither-tool case: this host has netstat in an sbin directory"
  else
    check "neither ss nor netstat: the pod is kept" "kept" "$(run_check)"
  fi
fi

if ((fails)); then
  printf '\n%d check(s) failed\n' "$fails"
  exit 1
fi
printf '\nall checks passed\n'
