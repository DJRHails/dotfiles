// Empty on purpose. This was a Bun preload that switched off Claude Code's agent progress
// summaries; settings.json now does that with CLAUDE_CODE_DISABLE_AGENT_PROGRESS_SUMMARIES.
// Shells opened before 2026-12-27 still export BUN_OPTIONS=--preload=<this file>, and every
// `bun` they start fails if it is missing. Delete it once those shells are gone.
