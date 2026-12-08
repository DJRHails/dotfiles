---
name: cdn-upload
description: Upload local files (figures, images, any asset) to the user's public CDN at cdn.hails.info (Cloudflare R2) and get back public https URLs. Use when an image/file needs a public URL — e.g. embedding a figure inline in a PRIVATE-repo GitHub PR/issue description (private-repo raw/blob links do NOT render; a public cdn.hails.info URL does, via GitHub's camo proxy), sharing a screenshot, or any "host this so it has a URL" need. Backed by the kb project's R2 scheme.
---

# cdn-upload

Run `~/.agents/skills/cdn-upload/scripts/cdn-upload <file>...`: it prints one public
`https://cdn.hails.info/img/<hash><ext>` URL per file, the same URL for the same bytes, and picks
its own route (a local rclone `r2:` remote, `gantry attach` inside a gantry worker, or the user's
Mac over ssh).

Embed as `![<repo-relative path>](<url>)`, keeping the file's original path as the alt text and
putting the human caption on a bold line below the image. Check a URL with
`curl -s -o /dev/null -w '%{http_code} %{content_type}' "$url"` (expect `200 image/png`).
