---
name: audit-agent-instructions
description: Audit and shorten oversized AGENTS.md or CLAUDE.md files, repo skills, and agent rules. Use when asked to measure instruction value, replace prose with executable checks, or audit guidance across repositories or user scope.
---

# Audit agent instructions

Identify guidance the agent receives automatically, guidance it can open on demand, and ordinary reference material. Use `python3 scripts/inventory.py <repo>` relative to this skill to list tracked files, Git blob sizes, and alias targets. Pass `--ref <revision>` to pin a baseline or `--root-only` when screening many repos. Read the actual loader configuration when it differs from Git. Treat encrypted blobs, outside-tree aliases, and generated overlays according to their source and access boundary.

For a fleet sweep, make the activity window and size cutoff explicit. Use recent default-branch work and observed usage. As a starting point, check 90 days and 8 KiB of root instructions, count aliases once, and report missing or stale repository access. Do each audit on a pinned revision.

## Replace or retain each claim

- Drop a restatement when the authoritative code, schema, test, or maintained reference provides the same guidance. Retain historical data, public contracts, and runnable human examples for their readers.
- Move a stable invariant to the existing lint, type, or test entry point where possible. Prove a violating fixture fails and the real tree passes before removing prose. Record the check's scope and preserve any semantics it cannot enforce.
- Keep concise judgment, permission boundaries, operational exceptions, and the rationale for high-impact decisions. Scope specialist instructions to the directories or optional guides where they are needed.

Use a more conservative pass on user-level files. Resolve aliases and generated copies to the canonical source. Remove exact or clear duplicates only when the surviving guidance is loaded in the same situations. Preserve host, permissions, production, privacy, and recovery distinctions. Keep the audit evidence private when it describes private infrastructure. Validate source changes and the affected loader or import path.

## Test uncertain guidance

Follow [the ablation protocol](references/ablation.md) when evidence from execution is needed before removing an instruction bundle. Keep uncertain rules when fresh, isolated trials or their approval are unavailable. Label mechanical audit results separately from experimental conclusions. Report the before and after byte counts, moved checks, kept risks, validation results, and remaining scope, with evidence links.
