#!/bin/bash

_agy_aliases_dir="${${(%):-%x}:A:h}"

# Resume an Antigravity CLI conversation by UUID (or unique prefix), cd-ing into
# its recorded workspace directory first — the agy analogue of claude::resume and
# pi::resume, printed by session-search as `agy::resume <id>`.
agy::resume() {
  emulate -L zsh
  local id=${1:-}
  [[ -n $id ]] || { print -u2 -- "agy::resume: usage: agy::resume <session-id-or-prefix> [options...]"; return 1; }
  shift

  local info dir
  info=$(python3 "$_agy_aliases_dir/resolve.py" "$id") || return 1
  id=$(print -r -- "$info" | jq -r .id)
  dir=$(print -r -- "$info" | jq -r .cwd)

  if [[ -n $dir ]]; then
    if [[ -d $dir ]]; then
      cd -- "$dir" || return 1
    else
      print -u2 -- "agy::resume: recorded workspace '$dir' no longer exists; resuming in $PWD"
    fi
  fi

  agy --resume "$id" "$@"
}
