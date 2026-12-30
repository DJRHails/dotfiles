#!/usr/bin/env bash
# Behavior suite for the bash PreToolUse guards: block-rm-rf.sh and check-encryption.sh.
# Self-contained: `bash tests/command-guards.test.sh`. Exits non-zero on failure.
# No command below is run; each is only handed to a hook as text.
set -u

hooks="$(cd "$(dirname "${BASH_SOURCE[0]}")/../modules/claude/hooks" && pwd)"
work="$(mktemp -d)"
trap 'find "$work" -depth -delete' EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
# A commit hook exports these, and they would point the fixture repos' git at this checkout.
unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX

fails=0
# expect <blocked|allowed> <hook> <command>
expect() {
  local got=allowed out
  out="$(jq -n --arg command "$3" --arg cwd "$work" \
    '{tool_input: {command: $command}, cwd: $cwd}' | bash "$hooks/$2")" \
    || got="exit $?"
  [[ $out == *'"block"'* ]] && got=blocked
  if [[ $got == "$1" ]]; then
    printf 'ok   %s: %s\n' "$1" "$3"
  else
    printf 'FAIL expected %s, got %s: %s\n' "$1" "$got" "$3"
    fails=$((fails + 1))
  fi
}

while IFS= read -r command; do
  expect blocked block-rm-rf.sh "$command"
done <<'EOF'
rm -rf x
rm x --recursive --force
cd /tmp && sudo rm -r -f x
/bin/rm -rf x
sudo /usr/bin/rm -fr x
\rm -rf x
(rm -rf x)
x="$(rm -rf y)"
bash -c "rm -rf x"
ssh host '/bin/rm -rf x'
(rm x -rf)
bash -c "rm -r x -f"
x=`rm -rf y`
echo "`rm -rf y`"
EOF

while IFS= read -r command; do
  expect allowed block-rm-rf.sh "$command"
done <<'EOF'
rm -r x
rm -f x
docker rm -f x
/tmp/rm/run -rf x
rg "rm -rf x" docs
echo "use rm -rf"
git commit -m "Docs (never rm -rf)"
bash build.sh -rf
EOF

expect allowed block-rm-rf.sh "cat > notes.md <<'EOF'
Never use \`rm -rf x\` here.
EOF"

# Two repos, each with one encrypted path, a copy of the secret outside it, and a clean file.
# `cat` stands in for the filter: the hook only asks git which paths the filter covers.
for repo in "$work" "$work/other"; do
  mkdir -p "$repo/secrets" "$repo/docs"
  git -C "$repo" init -q
  git -C "$repo" config filter.glassine.clean cat
  echo 'secrets/** filter=glassine' >"$repo/.gitattributes"
  echo "the secret text of $repo" >"$repo/secrets/key.md"
  git -C "$repo" add .gitattributes secrets
  cp "$repo/secrets/key.md" "$repo/docs/leak.md"
  echo 'nothing to hide' >"$repo/docs/clean.md"
done

while IFS= read -r command; do
  expect blocked check-encryption.sh "$command"
done <<'EOF'
git add docs/leak.md
git add docs/leak.md && git commit -m x
git status; git add docs
cd docs && git add leak.md
git -C other add docs/leak.md
git -C other add docs/leak.md && git add docs/clean.md
echo hi > docs/new.md && git add docs/new.md docs/leak.md
(cd secrets && ls) && git add docs/leak.md
EOF

expect blocked check-encryption.sh 'git add \
  docs/leak.md'

while IFS= read -r command; do
  expect allowed check-encryption.sh "$command"
done <<'EOF'
git add docs/clean.md
git -C other add secrets
echo "git commit docs/leak.md"
cd /nonexistent && git add leak.md
EOF

git -C "$work" add docs/leak.md
expect blocked check-encryption.sh 'cd docs && git commit -m x'

if ((fails)); then
  printf '\n%d check(s) failed\n' "$fails"
  exit 1
fi
printf '\nall checks passed\n'
