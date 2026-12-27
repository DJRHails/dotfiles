#!/bin/bash
set -euo pipefail
# Hook: Block rm -rf, suggest trash instead

CMD=$(jq -r '.tool_input.command // empty')
[[ -z "$CMD" ]] && exit 0

# Match recursive+force in any order/format: -rf, -fr, -Rf, -r -f,
# --recursive --force, flags after operands. Split the command on
# separators (;, |, &, newline) so each rm is checked against only
# its own flags.
RECURSIVE_FLAG='(^|[[:space:]])(-[[:alnum:]]*[rR][[:alnum:]]*|--recursive)'
FORCE_FLAG='(^|[[:space:]])(-[[:alnum:]]*f[[:alnum:]]*|--force)'

# `rm` as a command word: bare, `\rm`, a path such as /bin/rm, or just inside `(` or `$(`.
RM_NAME='(\\|[^[:space:]"'\''`]*/)?rm([[:space:]]|$)'
RM_WORD="(^|[[:space:](])$RM_NAME"
# An rm that opens the segment or a `(` can end its flags at the `)`. Any other rm may be text, as
# in `echo "(never rm -rf)"`, so its flags must end at a space.
RM_IN_PARENS="(^[[:space:]]*|[(])$RM_NAME"
# A quoted rm only runs when a shell is handed the string; elsewhere it is text (`rg "rm -rf x"`).
RM_IN_SCRIPT='(^|[[:space:]/(])(bash|sh|zsh|dash|eval|ssh)[[:space:]]([^"'\'']*[[:space:]])?["'\'']'"$RM_NAME"

# The command, then the bodies of any backticks in it. The lexer finds those, not RM_WORD, because
# it can tell a backtick that runs from one in Markdown written through a quoted heredoc.
scripts() {
  echo "$CMD"
  if [[ $CMD == *'`'* ]]; then
    python3 -c '
import sys
sys.path.insert(0, sys.argv[1])
from shell_walk import command_substitutions
for _, body in command_substitutions(sys.stdin.read()):
    print(body)
' "$(dirname "$0")/lib" <<<"$CMD"
  fi
}

# is_forced_recursive_rm <segment> <rm pattern> <characters besides a space that may end a flag>
is_forced_recursive_rm() {
  local flag_end="([[:space:]$3]|\$)"
  echo "$1" | grep -qE "$2" \
    && echo "$1" | grep -qE "$RECURSIVE_FLAG$flag_end" \
    && echo "$1" | grep -qE "$FORCE_FLAG$flag_end"
}

while IFS= read -r segment; do
  [[ $segment == *rm* ]] || continue # the greps below are slow, and this runs on every line
  if is_forced_recursive_rm "$segment" "$RM_WORD" '' \
    || is_forced_recursive_rm "$segment" "$RM_IN_PARENS" ')' \
    || is_forced_recursive_rm "$segment" "$RM_IN_SCRIPT" ")\"'"; then
    jq -n '{
      decision: "block",
      reason: "Use trash instead of rm -rf. The trash command moves files to the system Trash (recoverable)."
    }'
    exit 0
  fi
done < <(scripts | tr ';|&\n' '\n\n\n\n')

exit 0
