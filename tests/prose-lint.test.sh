#!/usr/bin/env bash
# Behavior suite for modules/agents/skills/prose-conventions/prose-lint.sh.
# Self-contained: `bash tests/prose-lint.test.sh`. Exits non-zero on failure.
#
# The takeaway-announcement and punchline-abstraction rules are scoped in a way
# a word list cannot express: `the gap` is banned only as the predicate of a
# summarising sentence, and stays legal in its literal sense — which the guide
# itself relies on ("Identify the gap in existing approaches"). Folding those
# nouns into BANNED_VOCAB is the obvious "simplification" and it silently
# breaks the carve-out, so both directions are pinned here.
set -u

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "$script_dir/.." && pwd)"
lint="$repo_root/modules/agents/skills/prose-conventions/prose-lint.sh"

work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT

fails=0

# Reports the categories prose-lint.sh raises for a single line of prose.
categories_for() {
  printf '%s\n' "$1" > "$work/sample.md"
  bash "$lint" "$work/sample.md" 2>/dev/null \
    | sed -e 's/\x1b\[[0-9;]*m//g' \
    | grep -o '\[[a-z-]*\]' || true
}

flags() {
  local label="$1" category="$2" line="$3"
  if categories_for "$line" | grep -qx "\[$category\]"; then
    printf 'ok   %s\n' "$label"
  else
    printf 'FAIL %s: expected [%s] for: %s\n' "$label" "$category" "$line"
    ((fails++))
  fi
}

ignores() {
  local label="$1" category="$2" line="$3"
  if categories_for "$line" | grep -qx "\[$category\]"; then
    printf 'FAIL %s: unexpected [%s] for: %s\n' "$label" "$category" "$line"
    ((fails++))
  else
    printf 'ok   %s\n' "$label"
  fi
}

# --- takeaway announcements are caught --------------------------------------

flags "number worth carrying" takeaway-announcement \
  "The number worth carrying is 4.2 percent."
flags "what matters here" takeaway-announcement \
  "What matters here is that latency halved."
flags "key insight" takeaway-announcement \
  "The key insight is that caching wins."
flags "real story" takeaway-announcement \
  "The real story is in the tail."
flags "this is the number that" takeaway-announcement \
  "This is the number that matters."
flags "key takeaway" takeaway-announcement \
  "The key takeaway is that caching wins."
flags "important part" takeaway-announcement \
  "The important part is the cache."
flags "this is the thing that" takeaway-announcement \
  "This is the thing that broke the build."

# --- abstract nouns as a punchline are caught -------------------------------
# Every noun and copula in the alternation gets a positive: covered only by a
# negative, an entry can be dropped from the list without failing anything.

flags "is the gap" punchline-abstraction \
  "The number worth carrying is the gap between the two runs."
flags "remains the tension" punchline-abstraction \
  "What is left over remains the tension in the design."
flags "was the delta" punchline-abstraction \
  "The finding was the delta between the two runs."
flags "becomes the disconnect" punchline-abstraction \
  "What is left over becomes the disconnect in the design."

# --- the literal sense stays legal ------------------------------------------
# Each of these appears in the repo's own prose; a false positive here trains
# the reader to ignore the category.

ignores "identify the gap" punchline-abstraction \
  "Identify the gap in existing approaches."
ignores "closed the gap" punchline-abstraction \
  "We closed the gap by rewriting the parser."
ignores "physical tension" punchline-abstraction \
  "The tension in the rope measured 40 newtons."
ignores "delta as a diff" punchline-abstraction \
  "Review only the new delta against the previously-reviewed head."
ignores "plain statement of a number" takeaway-announcement \
  "Throughput rose from 900 to 1,340 requests per second."
# The takeaway pattern carries a carve-out of its own, anchored on the literal
# `the`: an abstract's contribution sentence is the one register where the
# construction earns its place. Dropping the anchor keeps every other check
# green, so this is the only line that pins it.
ignores "abstract contribution sentence" takeaway-announcement \
  "Our key insight is that caching wins."

# --- phrases match whole words only ------------------------------------------
# Each negative is a line the response gate sent back for a rewrite on the gantry
# fleet (2026-10-09/10): the phrase matched inside a longer word or the literal
# sense of the verb, and the rewrite cost a whole turn.

flags "stands as a testament" copula-avoidance \
  "The archive stands as a testament to the team."
flags "serves as" copula-avoidance \
  "The cache serves as the source of truth."
flags "features a" copula-avoidance \
  "The release features a new scheduler."
ignores "features are" copula-avoidance \
  "Name sub-features are destroyed by both JS adversaries."
ignores "features and" copula-avoidance \
  "The sample set starts once the features and the dataset land."
ignores "stands as posted" copula-avoidance \
  "My review stands as posted, with the fix in ec7dc9a."
flags "here is a" sycophantic \
  "Here is a summary of the run."
ignores "there is a" sycophantic \
  "The jury's role there is a robustness check."
flags "imperative note that" unnecessary-word \
  "Note that the cache is cold on the first run."
flags "list item note that" unnecessary-word \
  "- **Note that** the cache is cold on the first run."
ignores "the noun note" unnecessary-word \
  "I sent the lane a note that the correction is relayed."
flags "banned word alone" banned-vocab \
  "This is a robust solution."
ignores "banned word ending a compound" banned-vocab \
  "A multivariate model over the obfuscation-robust features."
flags "functions as" copula-avoidance \
  "The service functions as a gateway."
flags "associated with" vague-connection \
  "He is associated with the orchestra."
ignores "disassociated with" vague-connection \
  "She disassociated with the group in 2019."
flags "isn't just, it" negative-parallelism \
  "It isn't just a tool, it is a platform."
flags "not a X, but a" negative-parallelism \
  "It was not a bug, but a feature."
flags "rather, it" negative-parallelism \
  "Rather, it constitutes a change."
ignores "bare rather than" negative-parallelism \
  "We cached it rather than recomputing it."

# --- file-level formatting tells fire on counts, not single lines -----------

flags "title case heading" title-case-heading "## The Big Fancy Heading"
ignores "sentence case heading" title-case-heading "## Signs of AI writing"
flags "emoji heading" emoji-heading "## Launch 🚀 plan"
# shellcheck disable=SC1111  # the curly quotes are the sample, not syntax
flags "curly quotes" curly-quotes "He said “cheap” twice."
flags "five bold lead-ins" bold-lead-in-list \
  "$(printf -- '- **Item %s:** text\n' 1 2 3 4 5)"
ignores "four bold lead-ins" bold-lead-in-list \
  "$(printf -- '- **Item %s:** text\n' 1 2 3 4)"
flags "three rules" thematic-break "$(printf -- '---\nx\n---\ny\n---\n')"
ignores "frontmatter delimiters" thematic-break "$(printf -- '---\ntitle: x\n---\nbody\n')"
flags "unicode bullet" unicode-decoration "• first point"
flags "maths-bold letters" unicode-decoration "This is 𝐯𝐞𝐫𝐲 important."
ignores "arrow between numbers" unicode-decoration "Accuracy rose 38.6 → 45.8."

# The em dash count is of uses, however they are spread over lines.
flags "four dashes on one line" excessive-em-dash \
  "One — two. Three — four. Five — six. Seven — eight."
flags "sentences that end in a closing quote" excessive-em-dash \
  'One — "two." Three — "four." Five — "six." Seven — "eight."'
ignores "two paired parentheticals" excessive-em-dash \
  "One — two — three. Four — five — six."
ignores "dashes as empty table cells" excessive-em-dash \
  $'| a | — | — | — |\n| b | — | — | 4 |\n| c | 3 | — | 4 |'

# A word repeated on a line is one hit, whatever character precedes each use.
repeats=$(categories_for "Robust, robust and (robust results." | grep -c '^\[banned-vocab\]$')
if [[ "$repeats" == 1 ]]; then
  printf 'ok   repeated word is one hit\n'
else
  printf 'FAIL repeated word is one hit: got %s [banned-vocab] hits\n' "$repeats"
  ((fails++))
fi

# A path it cannot read is an error, not a clean file.
bash "$lint" "$work/missing.md" > /dev/null 2>&1
status=$?
if [[ "$status" == 2 ]]; then
  printf 'ok   unreadable file is an error\n'
else
  printf 'FAIL unreadable file is an error: exit %s\n' "$status"
  ((fails++))
fi

# Rules that fail to print are an error, not a shorter list and a clean file.
mkdir "$work/broken"
cp "${lint%.sh}-scan.pl" "$work/broken/"
# shellcheck disable=SC2016  # the expansions are source text being replaced
sed 's/"${COPULA_AVOIDANCE\[@\]}"/"${NO_SUCH_LIST}"/' "$lint" > "$work/broken/prose-lint.sh"
printf 'Plain text.\n' > "$work/plain.md"
output=$(bash "$work/broken/prose-lint.sh" "$work/plain.md" 2>&1)
status=$?
if [[ "$status" != 0 && "$output" == *NO_SUCH_LIST* && "$output" != *"No AI writing"* ]]; then
  printf 'ok   broken rule list is an error\n'
else
  printf 'FAIL broken rule list is an error: exit %s: %s\n' "$status" "$output"
  ((fails++))
fi

# A run of spaces after a sentence end once took perl minutes to backtrack through.
printf 'Done.%1000sNext\n' '' > "$work/spaces.md"
started=$SECONDS
bash "$lint" "$work/spaces.md" > /dev/null 2>&1
elapsed=$((SECONDS - started))
if ((elapsed < 3)); then
  printf 'ok   long run of spaces is quick\n'
else
  printf 'FAIL long run of spaces is quick: took %ss\n' "$elapsed"
  ((fails++))
fi

if ((fails)); then
  printf '\n%d check(s) failed\n' "$fails"
  exit 1
fi
printf '\nall checks passed\n'
