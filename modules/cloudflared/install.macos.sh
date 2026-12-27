# shellcheck shell=bash
. "$DOTFILES/scripts/core/main.sh"

if platform::command_exists cloudflared; then
  log::success "cloudflared"
else
  brew install cloudflared
  log::result $? "cloudflared"
fi
