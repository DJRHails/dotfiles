#!/bin/bash
# Hook: Detect when encrypted content escapes its encryption boundary
# Catches: moved/copied files, renamed folders, content pasted elsewhere

set -e

INPUT=$(cat)
COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty')

# Only check on git commit/add commands. This is the cheap test; staging_calls.py does the parsing.
if [[ ! "$COMMAND" =~ git[[:space:]].*(commit|add) ]]; then
    exit 0
fi

CWD=$(echo "$INPUT" | jq -r '.cwd')
CALLS=$(python3 "$(dirname "$0")/lib/staging_calls.py" "$CWD" <<< "$COMMAND")

# Signature of a file's content (first 500 chars, whitespace-stripped, first
# 100 chars), hashed per-platform: md5 on darwin, md5sum elsewhere.
content_signature() {
    local normalized
    # LC_ALL=C: macOS tr aborts on bytes that are invalid UTF-8, which made
    # every binary file hash to the empty string and collide with each other.
    # \0 stripped explicitly: bash command substitution warns on (and drops)
    # null bytes, which encrypted binary content is full of
    normalized=$(head -c 500 "$1" 2>/dev/null | LC_ALL=C tr -d '[:space:]\0' | head -c 100)
    if [[ "$(uname)" == "Darwin" ]]; then
        printf '%s' "$normalized" | md5 -q
    else
        printf '%s' "$normalized" | md5sum | cut -d' ' -f1
    fi
}

# Signatures are md5 hex, so the first tab always ends the key; take the rest of the line verbatim
# so filenames containing tabs survive.
signature_owner() {
    printf '%s' "$ENCRYPTED_SIGNATURES" \
        | awk -v want="$1" 'index($0, want "\t") == 1 { print substr($0, length(want) + 2); exit }'
}

# Function to check if path matches any crypt pattern
matches_crypt_pattern() {
    local filepath="$1"
    local regex
    for pattern in "${CRYPT_PATTERNS[@]}"; do
        # Convert glob to regex; placeholder keeps the second sed from
        # rewriting the '*' inside the '.*' that '**' just produced
        regex=$(echo "$pattern" | sed -e 's/\*\*/__GLOBSTAR__/g' -e 's/\*/[^\/]*/g' -e 's/__GLOBSTAR__/.*/g')
        if [[ "$filepath" =~ ^$regex$ ]]; then
            return 0
        fi
    done
    return 1
}

ERRORS=()

# Check the files staged, or about to be staged, in the repo at $1; the latter are $2.
check_repo() {
    cd "$1"

    # Get encryption patterns from .gitattributes
    CRYPT_PATTERNS=()
    if [[ -f .gitattributes ]]; then
        while IFS= read -r line; do
            [[ -z "$line" || "$line" =~ ^# ]] && continue
            if [[ "$line" =~ filter=glassine ]]; then
                pattern=$(echo "$line" | awk '{print $1}')
                CRYPT_PATTERNS+=("$pattern")
            fi
        done < .gitattributes
    fi

    [[ ${#CRYPT_PATTERNS[@]} -eq 0 ]] && return 0

    # Get list of currently encrypted files (decrypted in worktree)
    ENCRYPTED_FILES=$(git ls-files | git check-attr --stdin filter 2>/dev/null \
        | sed -n 's/: filter: glassine$//p' || true)

    # Build content signatures of encrypted files, as tab-delimited "<sig>\t<file>" lines rather than
    # an associative array: `declare -A` is bash 4+, and the shebang is /bin/bash, which on macOS is
    # always 3.2. It failed with "declare: -A: invalid option", and because this runs as a PreToolUse
    # hook that non-zero exit blocked every `git commit`/`git add` the agent attempted.
    ENCRYPTED_SIGNATURES=""
    while IFS= read -r file; do
        [[ -z "$file" || ! -f "$file" ]] && continue
        sig=$(content_signature "$file")
        ENCRYPTED_SIGNATURES="${ENCRYPTED_SIGNATURES}${sig}	${file}
"
    done <<< "$ENCRYPTED_FILES"

    # Check staged files that are NOT in encrypted paths
    STAGED_FILES=$(printf '%s\n%s' "$2" "$(git diff --cached --name-only 2>/dev/null || true)" | sort -u)

    while IFS= read -r file; do
        [[ -z "$file" || ! -f "$file" ]] && continue

        # Skip if file IS in an encrypted path (it's fine)
        if matches_crypt_pattern "$file"; then
            continue
        fi

        # Check if this file's content matches any encrypted file
        sig=$(content_signature "$file")

        original=$(signature_owner "$sig")
        if [[ -n "$original" ]]; then
            # A file matching itself is inside the boundary by definition
            # (ENCRYPTED_FILES only lists files the glassine attribute covers)
            [[ "$original" == "$file" ]] && continue
            ERRORS+=("'$file' appears to contain content from encrypted file '$original' but is not in an encrypted path")
        fi
    done <<< "$STAGED_FILES"
}

# One call per line: directory, verb, arguments. Consecutive calls in one repo are checked together.
ROOT=""
ADDING=""
while IFS=$'\t' read -r -a call; do
    [[ -n "${call[0]}" && -d "${call[0]}" ]] || continue
    # Check if this repo uses glassine
    git -C "${call[0]}" config --get filter.glassine.clean &>/dev/null || continue
    root=$(git -C "${call[0]}" rev-parse --show-toplevel)
    if [[ -n "$ROOT" && "$root" != "$ROOT" ]]; then
        check_repo "$ROOT" "$ADDING"
        ADDING=""
    fi
    ROOT="$root"
    if [[ "${call[1]}" == add ]]; then
        # Nothing is staged yet when this hook runs, so ask git what the add would stage.
        # Without --ignore-missing, one path the command has yet to create hides all the others.
        ADDING+=$(git -C "${call[0]}" add --dry-run --ignore-missing "${call[@]:2}" \
            2>/dev/null </dev/null \
            | sed -n "s/^add '\(.*\)'\$/\1/p" || true)$'\n'
    fi
done <<< "$CALLS"
if [[ -n "$ROOT" ]]; then
    check_repo "$ROOT" "$ADDING"
fi

# Report errors
if [[ ${#ERRORS[@]} -gt 0 ]]; then
    jq -n \
        --arg reason "$(printf '• %s\n' "${ERRORS[@]}")" \
        '{
            decision: "block",
            reason: ("Encrypted content may have escaped encryption boundary:\n\n" + $reason + "\n\nEither:\n1. Move the file back to an encrypted path\n2. Add the new path to .gitattributes with filter=glassine\n3. Remove sensitive content from the file")
        }'
    exit 0
fi

exit 0
