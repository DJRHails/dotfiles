#!/bin/bash
set -euo pipefail
# Hook: Block rm -rf, suggest trash instead

CMD=$(jq -r '.tool_input.command // empty')
[[ -z "$CMD" ]] && exit 0

# Match recursive+force in any order/format: -rf, -fr, -Rf, -r -f,
# --recursive --force, flags after operands. Split the command on
# separators (;, |, &, newline) so each rm is checked against only
# its own flags.
# A flag may also end at the quote, `)` or backtick that closes the command.
FLAG_END='([[:space:])"'\''`]|$)'
RECURSIVE_FLAG='(^|[[:space:]])(-[[:alnum:]]*[rR][[:alnum:]]*|--recursive)'"$FLAG_END"
FORCE_FLAG='(^|[[:space:]])(-[[:alnum:]]*f[[:alnum:]]*|--force)'"$FLAG_END"

# `rm` as a command word: bare, `\rm`, a path such as /bin/rm, or just inside `(` or `$(`.
RM_NAME='(\\|[^[:space:]"'\''`]*/)?rm([[:space:]]|$)'
RM_WORD="(^|[[:space:](])$RM_NAME"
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

while IFS= read -r segment; do
  echo "$segment" | grep -qE "$RM_WORD|$RM_IN_SCRIPT" || continue
  if echo "$segment" | grep -qE "$RECURSIVE_FLAG" \
    && echo "$segment" | grep -qE "$FORCE_FLAG"; then
    jq -n '{
      decision: "block",
      reason: "Use trash instead of rm -rf. The trash command moves files to the system Trash (recoverable)."
    }'
    exit 0
  fi
done < <(scripts | tr ';|&\n' '\n\n\n\n')

exit 0
