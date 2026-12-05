#!/usr/bin/env zsh
# Behaviour suite for agy::resume (modules/agy/aliases.zsh): a session id or a
# unique prefix resolves to the conversation's recorded workspace and resumes via
# `agy --resume <id>`; an ambiguous prefix and a subagent-only id both refuse.
# Self-contained: `zsh -f tests/agy-resume.test.zsh`. Exits non-zero on failure.
set -u

script_dir="${0:A:h}"
aliases_zsh="$script_dir/../modules/agy/aliases.zsh"

work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
export HOME="$work/home"
unset ANTIGRAVITY_HOME

agy_dir="$HOME/.gemini/antigravity-cli"
mkdir -p "$work/proj-a" "$work/proj-b" "$agy_dir/brain"

unique_id="aaaa1111-0000-4000-8000-000000000001"
sibling_id="aaaa2222-0000-4000-8000-000000000002"
subagent_id="cccc4444-0000-4000-8000-000000000004"
no_ws_id="dddd5555-0000-4000-8000-000000000005"

mk_transcript() {
  local id=$1
  mkdir -p "$agy_dir/brain/$id/.system_generated/logs"
  printf '{"source":"USER_EXPLICIT","type":"USER_INPUT","content":"hi"}\n' \
    > "$agy_dir/brain/$id/.system_generated/logs/transcript.jsonl"
}

mk_transcript "$unique_id"
mk_transcript "$sibling_id"
mk_transcript "$subagent_id"
mk_transcript "$no_ws_id"

python3 - "$agy_dir/conversation_summaries.db" "$work" "$unique_id" "$sibling_id" "$subagent_id" "$no_ws_id" <<'PY'
import json, sqlite3, sys
db, work, uid, sid, sub, nows = sys.argv[1:]
conn = sqlite3.connect(db)
conn.execute("""
CREATE TABLE conversation_summaries (
    conversation_id TEXT PRIMARY KEY,
    workspace_uris TEXT NOT NULL DEFAULT "[]",
    parent_conversation_id TEXT NOT NULL DEFAULT "",
    nesting_depth INTEGER NOT NULL DEFAULT 0
)
""")
conn.executemany(
    "INSERT INTO conversation_summaries VALUES (?, ?, ?, ?)",
    [
        (uid, json.dumps([f"file://{work}/proj-a"]), "", 0),
        (sid, json.dumps([f"file://{work}/proj-b"]), "", 0),
        (sub, json.dumps([f"file://{work}/proj-a"]), uid, 1),
        (nows, "[]", "", 0),
    ],
)
conn.commit()
conn.close()
PY

source "$aliases_zsh"
agy() { print "AGY $* in $PWD"; }

fails=0
check() {
  if [[ $2 == "$3" ]]; then
    print "ok   $1"
  else
    print "FAIL $1: expected [$2] got [$3]"
    (( fails++ ))
  fi
}
check_rc() {
  if (( $2 == $3 )); then
    print "ok   $1"
  else
    print "FAIL $1: expected rc $2 got $3"
    (( fails++ ))
  fi
}

check "unique prefix resolves to full id and cds into workspace" \
  "AGY --resume $unique_id in $work/proj-a" "$(agy::resume aaaa1111 2>&1)"
check "full id resolves and forwards extra flags" \
  "AGY --resume $unique_id --effort high in $work/proj-a" "$(agy::resume "$unique_id" --effort high 2>&1)"
check "session without recorded workspace resumes in current directory" \
  "AGY --resume $no_ws_id in $work/proj-b" "$(cd "$work/proj-b" && agy::resume dddd5555 2>&1)"

ambiguous_out="$(agy::resume aaaa 2>&1)"
ambiguous_rc=$?
check_rc "ambiguous prefix refuses" 1 $ambiguous_rc
check "ambiguous prefix names both sessions" \
  "$unique_id $sibling_id" \
  "$(print -r -- "$ambiguous_out" | grep -o '[a-f0-9-]\{36\}' | sort | tr '\n' ' ' | sed 's/ $//')"

agy::resume cccc4444 >/dev/null 2>&1
check_rc "subagent-only id is not resumable" 1 $?
agy::resume zzzz >/dev/null 2>&1
check_rc "unknown id refuses" 1 $?
agy::resume >/dev/null 2>&1
check_rc "missing argument refuses" 1 $?

broken="$work/broken-agy"
mkdir -p "$broken/brain/$unique_id/.system_generated/logs"
cp "$agy_dir/brain/$unique_id/.system_generated/logs/transcript.jsonl" \
  "$broken/brain/$unique_id/.system_generated/logs/"
python3 -c 'import sqlite3, sys; sqlite3.connect(sys.argv[1]).execute("CREATE TABLE conversation_summaries (conversation_id TEXT)")' \
  "$broken/conversation_summaries.db"
broken_out="$(ANTIGRAVITY_HOME=$broken agy::resume aaaa1111 2>&1)"
check_rc "unreadable summaries db refuses" 1 $?
check "unreadable summaries db is named" 1 \
  "$(print -r -- "$broken_out" | grep -c 'cannot read .*conversation_summaries.db')"

if (( fails > 0 )); then
  print "$fails failure(s)"
  exit 1
fi
print "all agy::resume checks passed"
