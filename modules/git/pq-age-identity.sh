#!/usr/bin/env bash
# Post-quantum glassine identity for this device.
#
# Run once per device: `bash ~/.files/modules/git/pq-age-identity.sh`. It ensures age >= 1.4.0,
# appends an ML-KEM-768 hybrid age identity to sops' default key file (if there is none yet) and
# prints ONLY the public age1pq1 recipient. The private key never leaves the device. Give that
# recipient to a host that can already decrypt and run `glassine allow <age1pq1…>` in each repo.
set -euo pipefail

export PATH="/opt/homebrew/bin:$HOME/.local/bin:$PATH"

case "$(uname -s)" in
Darwin) keyfile="$HOME/Library/Application Support/sops/age/keys.txt" ;;
*) keyfile="${XDG_CONFIG_HOME:-$HOME/.config}/sops/age/keys.txt" ;;
esac

age_ok() {
  command -v age-keygen >/dev/null && command -v age >/dev/null || return 1
  local v
  v=$(age --version | sed 's/^v//')
  [ "$(printf '%s\n1.4.0\n' "$v" | sort -V | head -1)" = "1.4.0" ]
}

if ! age_ok; then
  if [ "$(uname -s)" = Darwin ]; then
    brew upgrade age >/dev/null 2>&1 || brew install age >/dev/null
  else
    case "$(uname -m)" in
    x86_64 | amd64) arch=amd64 ;;
    aarch64 | arm64) arch=arm64 ;;
    armv6l | armv7l) arch=arm ;;
    *)
      echo "error: no age v1.4.0 release for $(uname -m); install age >= 1.4.0 by hand" >&2
      exit 1
      ;;
    esac
    tmp=$(mktemp -d)
    curl -fsSL -o "$tmp/age.tgz" \
      "https://github.com/FiloSottile/age/releases/download/v1.4.0/age-v1.4.0-linux-$arch.tar.gz"
    tar -xzf "$tmp/age.tgz" -C "$tmp"
    mkdir -p "$HOME/.local/bin"
    install -m 755 "$tmp/age/age" "$tmp/age/age-keygen" "$HOME/.local/bin/"
    find "$tmp" -delete
  fi
fi
age_ok || {
  echo "error: age >= 1.4.0 with -pq not available on $(hostname -s)" >&2
  exit 1
}

mkdir -p "$(dirname "$keyfile")"
chmod 700 "$(dirname "$keyfile")"
if ! grep -q '^AGE-SECRET-KEY-PQ-1' "$keyfile" 2>/dev/null; then
  umask 077
  # A key file without a final newline would glue our header onto its last identity line,
  # and sops then rejects the whole file — every existing identity stops decrypting.
  if [ -s "$keyfile" ] && [ -n "$(tail -c1 "$keyfile")" ]; then
    echo >>"$keyfile"
  fi
  {
    echo "# post-quantum glassine identity for $(hostname -s), created $(date -u +%F)"
    age-keygen -pq 2>/dev/null
  } >>"$keyfile"
fi
chmod 600 "$keyfile"
grep '^AGE-SECRET-KEY-PQ-1' "$keyfile" | head -1 | age-keygen -y
