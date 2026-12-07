---
name: variations
description: "Generate alternative wordings for a phrase, line, title or image in a piece of writing, each labelled with a probability and spread deliberately across the whole distribution, from the obvious pick to the far tail. Use when the user asks for variations, alternatives, other ways to say X, options for a line, or 'same way X is Y' examples, especially with 'probability', 'spread' or 'full tail'."
---

# Variations

Give ~10 options for the marked slot, each labelled with the probability p that you'd have written
it unprompted. First say the slot's job, tone and grammar. Space p logarithmically from ~0.4 (the
safe rewrite) to ≤0.001 (the strange one), and vary the mechanism (scene, understatement, scale,
joke), not just the words. Obey house style. Show a `p | Variation | Note` table, highest p first,
then recommend a middle and a tail pick. For a new axis ("more visual"), regenerate the whole
spread. On a pick, edit it in and show it.
