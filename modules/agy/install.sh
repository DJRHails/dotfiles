# shellcheck shell=bash

##? Install the Antigravity CLI (agy) and seed its settings.
##?
##? The binary comes from Google's official installer into ~/.local/bin (on PATH
##? via modules/zsh/zshenv); agy self-updates in the background after that.
##? Settings live in ~/.gemini/antigravity-cli/settings.json, which agy itself
##? writes, so it is merged into rather than symlinked.

. "$DOTFILES/scripts/core/main.sh"

agy_bin_dir="$HOME/.local/bin"

if platform::command_exists agy || [ -x "$agy_bin_dir/agy" ]; then
  log::success "Antigravity CLI already installed"
else
  log::info "Installing Antigravity CLI..."
  # The installer ends with `agy install`, which appends a PATH export to
  # ~/.zshrc, ~/.bashrc and ~/.profile even when the dir is already on PATH.
  # ~/.zshrc is a symlink into this repo, so run the installer under a
  # throwaway HOME: the binary still lands in the real ~/.local/bin via --dir.
  agy_installer="$(mktemp)"
  agy_home="$(mktemp -d)"
  curl -fsSL https://antigravity.google/cli/install.sh -o "$agy_installer" &&
    HOME="$agy_home" bash "$agy_installer" --dir "$agy_bin_dir"
  log::result $? "Antigravity CLI installed"
  rm -rf -- "$agy_installer" "$agy_home"
fi

# Defaults for a fresh host. An existing value is the user's choice and is left
# alone, as is every other key.
#   useG1Credits  AI-credit overage is off when absent; the explicit false means a
#                 host never bills credits silently.
#   historySize   agy keeps only the last 2000 prompts unless told otherwise; -1
#                 keeps them all. (Saved conversations go only when you clean them.)
agy_settings="$HOME/.gemini/antigravity-cli/settings.json"
mkdir -p "$(dirname "$agy_settings")"
python3 - "$agy_settings" <<'PY'
import json
import sys
from pathlib import Path

path = Path(sys.argv[1])
settings = json.loads(path.read_text()) if path.exists() else {}
if not isinstance(settings, dict):
    sys.exit(f"{path}: expected a JSON object, found {type(settings).__name__}")
merged = {"useG1Credits": False, "historySize": -1} | settings
if merged != settings:
    path.write_text(json.dumps(merged, indent=2) + "\n")
PY
log::result $? "Antigravity CLI settings (defaults: no credit overage, full prompt history)"
