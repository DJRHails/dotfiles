#!/usr/bin/env bash
# Publish site/ to https://logos.hails.info/index.html (a bucket domain has no page at /).
# Needs the rclone `r2:` remote.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
bucket="logos-hails-info"

# A mark that no longer closes must not reach the site.
node "$root/scripts/render.mjs" --out "$(mktemp -d)"
# The edge caches .js and .css by default, so ask it to revalidate or a deploy looks stale.
rclone sync "$root/site" "r2:$bucket" --checksum --header-upload "Cache-Control: no-cache"
echo "https://logos.hails.info/index.html"
