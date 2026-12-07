---
name: variations
description: "Generate alternative wordings for a phrase, line, title or image in a piece of writing, each labelled with a probability and spread deliberately across the whole distribution, from the obvious pick to the far tail. Use when the user asks for variations, alternatives, other ways to say X, options for a line, or 'same way X is Y' examples, especially with 'probability', 'spread' or 'full tail'."
---

# Variations

Give about ten alternatives for one slot in a piece of writing, each labelled with the
probability you'd have written it unprompted. Naming probabilities pushes you off the mode;
the tail is the point.

1. Quote the sentence, mark the slot ("I turn to GitHub for ___"), and note its job, tone, grammar.
2. Every candidate obeys the house style (the project's CLAUDE.md/AGENTS.md, `prose-conventions`).
3. Space p roughly logarithmically, from ~0.4 (the safe rewrite) down to ≤0.001 (the strange one).
   Vary the mechanism, not just the words: a scene, understatement, scale contrast, a joke.
4. Show a `p | Variation | Note` table, highest p first; the note says what the line does or risks.
5. Recommend one or two picks, usually one from the middle and one from the tail.
6. Asked for an axis ("more visual")? Regenerate the whole spread along it; don't append.
7. When the user picks one, edit it in, reworking the sentence so it fits, and show the result.
   Leave it uncommitted unless the user or the repo's rules say otherwise.
