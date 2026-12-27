#!/usr/bin/env bash
. "$DOTFILES/scripts/core/main.sh"

# shellcheck disable=SC2120  # searchDir is optional; callers rely on the default
scan::find_modules() {
  scanned_modules=()
  local searchDir="${1:-"$DOTFILES/modules"}"
  while IFS=  read -r -d $'\0'
  do
    scanned_modules+=("$REPLY")
  done < <(find -H "$searchDir" -mindepth 1 -maxdepth 1 -type d -print0)
  log::header "Found $(log::bold "${#scanned_modules[@]} modules")"
}

# Uses skipQuestions & allModules
scan::find_valid_modules() {

  if [ "${allModules:-}" = true ]
  then
    scan::find_modules
    scanned_valid_modules=("${scanned_modules[@]}")
    return
  fi

  if [ "${skipQuestions:-}" = true ] || [ ${#scanned_valid_modules[@]} -gt 0 ]
  then
    # Modules already specified via args (--cli, explicit list, etc.)
    return
  fi

  scan::find_modules
  for moduleDir in "${scanned_modules[@]}"
  do
    feedback::ask_for_confirmation "Do you want to execute '${moduleDir##*/}'"
    if feedback::answer_is_yes
    then
      scanned_valid_modules+=("$moduleDir")
    fi
  done
}
