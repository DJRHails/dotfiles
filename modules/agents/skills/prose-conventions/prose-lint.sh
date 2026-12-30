#!/usr/bin/env bash
set -euo pipefail

# prose-lint.sh — scan text files for AI writing patterns
# Usage: prose-lint.sh <file ...>
# Requires: perl (prose-lint-scan.pl does the matching)

# --- Word lists (kept in sync with SKILL.md) ---

BANNED_VOCAB=(
  delve tapestry woven intricate interplay
  underscore highlight showcase
  meticulous adept swift
  robust leverage nuanced
  additionally crucial pivotal vital
  enduring lasting foster cultivate
  enhance garner vibrant nestled
  breathtaking stunning testament profound
  spine
  bolstered exemplifies valuable
  renowned esteemed acclaimed
  lift
  # "harness" and "dynamic" stay in SKILL.md only: test harnesses and dynamic
  # dispatch are everyday technical terms here.
  utili[sz]e facilitate streamline empower
  mosaic symphony labyrinth beacon cornerstone
  holistic multifaceted transformative
)

BANNED_ATMOSPHERIC=(
  liminal
)

# The article is part of each pattern: the tic is "stands as a testament", while
# "the review stands as posted" and "sub-features are" are plain English.
COPULA_AVOIDANCE=(
  "serves as" "stands as (a|an|the)" "marks (a|an)" "represents (a|an)"
  "boasts (a|an)" "features (a|an)" "offers (a|an)"
  "functions as" "operates as" "maintains (a|an)"
  # "refers to" is legitimate in definitional technical prose; it is listed
  # because LLM copyedits reach for it to dodge "is". Expect false positives.
  "refers to"
)

# Indirect links that abstract away a relationship the sentence should name.
# "associated with" is correct in statistical writing about correlation; treat
# hits in that context as expected, not as defects.
VAGUE_CONNECTION=(
  "in connection with" "in association with" "associated with"
)

FILLER_PHRASES=(
  "in order to" "due to the fact" "it is important to note"
  "at this point in time" "has the ability to"
  "in the event that" "for the purpose of"
  "that being said" "let's unpack" "the journey doesn't end"
)

SYCOPHANTIC=(
  "great question" "you're absolutely right"
  "i hope this helps" "let me know if"
  "here is a" "of course!" "certainly!"
)

SIGNIFICANCE_PUFFERY=(
  "pivotal moment" "vital role" "key role"
  "broader trends" "evolving landscape"
  "enduring testament" "lasting legacy"
  "marking a" "shaping the" "setting the stage"
  "indelible mark" "deeply rooted"
  "the future looks bright" "exciting times"
)

NEGATIVE_PARALLELISMS=(
  "not only.*but"
  "it's not just.*it's"
  "it's not merely.*it's"
  "doesn't just"
  "is(n't| not) just [^,.;:!?]+[,—-]+ (it|they|that)"
  "\\bnot (a|an|the) [^,.;:!?]{1,40}, but (a|an|the)\\b"
  # The "X rather than Y" variant only reads as parallelism in this framing;
  # a bare "rather than" is ordinary English and is deliberately not matched.
  "^rather, (it|this|that|they) "
)

UNNECESSARY_WORDS=(
  genuinely currently literally precisely arguably
)

UNNECESSARY_PHRASES=(
  "in many ways" "to some extent" "it could be said"
  "it's worth noting"
)

# "Note that X" is filler only as the imperative that opens a sentence or a list
# item; "I sent the lane a note that the fix landed" uses the noun.
# No two space runs touch: perl backtracks through every split of adjacent ones,
# which takes minutes on a sentence end followed by a couple of thousand spaces.
IMPERATIVE_NOTE="(^[[:space:]]*|[.!?:;(][[:space:]]+)(([-*+]|[0-9]+[.)])[[:space:]]*)?"
IMPERATIVE_NOTE+="(\\*\\*|__?)?(please )?(note|observe) that\\b"

BANNED_PHRASES=(
  "dive into" "deep dive" "align with" "in conclusion" "that said"
  "diverse array" "wide range of" "a multitude of"
  "commitment to" "resonate with"
  "in the heart of" "natural beauty"
  "focal point" "reflects broader"
)

TAKEAWAY_ANNOUNCEMENTS=(
  "\\b(the (number worth carrying|thing to remember|interesting part|real story|key insight|key takeaway|important part)|what matters here) (is|was)\\b"
  "\\bthis is the (number|part|bit|thing) that\\b"
)

# Scoped to the summarising-predicate use only. The literal sense stays legal,
# so "identify the gap in prior work" must not match.
PUNCHLINE_ABSTRACTIONS=(
  "\\b(is|was|remains|becomes) the (gap|disconnect|tension|delta)\\b"
)

# --- Rules ---
# Each helper prints rules for prose-lint-scan.pl, which matches them all in one
# process. Starting ripgrep once per phrase took over half a second a call, and
# the response gate pays that at the end of every turn.

# Patterns of one category, matched case-insensitively, one hit per match.
scan() {
  local category="$1" pattern
  shift
  for pattern in "$@"; do
    printf 'scan\t%s\t%s\n' "$category" "$pattern"
  done
}

# Phrases as whole-word patterns: "here is a" must not match "there is a", nor
# "marks a" the start of "marks an".
scan_phrases() {
  local category="$1" phrase re word_end='[[:alnum:])]$'
  shift
  for phrase in "$@"; do
    re="\\b$phrase"
    [[ "$phrase" =~ $word_end ]] && re+="\\b"
    scan "$category" "$re"
  done
}

# Counted per file rather than reported per line: one instance is a choice, a
# page of them is a paste. Counts are matching lines, or every match in
# prose lines with `each`.
count() {
  local category="$1" pattern="$2" threshold="$3" noun="$4" unit="${5:-line}"
  printf 'count\t%s\t%s\t%s\t%s\t%s\n' "$category" "$pattern" "$threshold" "$noun" "$unit"
}

any_of() {
  local IFS='|'
  printf '%s' "$*"
}

ing_pattern="\\b(highlighting|underscoring|emphasi[sz]ing|ensuring|"
ing_pattern+="reflecting|symboli[sz]ing|contributing to|cultivating|"
ing_pattern+="fostering|encompassing|showcasing|enhancing)\\b"

vague_pattern="(experts believe|industry observers|some critics argue|"
vague_pattern+="several sources|observers have cited)"

# Rule of three (balanced "X, Y, and Z" tricolons), a heuristic: three short
# items (one to three words each) joined by two commas and "and"/"or", the last
# ending the clause. Short items are what make a tricolon rhetorical ("fast,
# reliable, and secure"); a list of clause-length steps ("loaded the image,
# appended the vars, and recreated the gateway") is a plain account and does not
# match. The first item must not follow a comma, so four-item lists (the
# recommended fix) do not match on their last three.
triad_item="[[:alnum:]'’-]+( [[:alnum:]'’-]+){0,2}"
triad_pattern="(^|[^,] )${triad_item}, ${triad_item},? (and|or) ${triad_item}([.;:!?)]|$)"

rules() {
  # A banned word that ends a hyphenated compound is a term, not vocabulary:
  # "obfuscation-robust features" names a property.
  scan banned-vocab "(^|[^-_[:alnum:]])($(any_of "${BANNED_VOCAB[@]}"))\\b"
  scan banned-atmospheric "\\b($(any_of "${BANNED_ATMOSPHERIC[@]}"))\\b"
  scan_phrases copula-avoidance "${COPULA_AVOIDANCE[@]}"
  scan_phrases vague-connection "${VAGUE_CONNECTION[@]}"
  scan_phrases filler-phrase "${FILLER_PHRASES[@]}"
  scan_phrases sycophantic "${SYCOPHANTIC[@]}"
  scan_phrases significance-puffery "${SIGNIFICANCE_PUFFERY[@]}"
  scan_phrases negative-parallelism "${NEGATIVE_PARALLELISMS[@]}"
  scan unnecessary-word "\\b($(any_of "${UNNECESSARY_WORDS[@]}"))\\b"
  scan_phrases unnecessary-word "${UNNECESSARY_PHRASES[@]}"
  scan unnecessary-word "$IMPERATIVE_NOTE"
  scan_phrases banned-vocab "${BANNED_PHRASES[@]}"
  scan takeaway-announcement "${TAKEAWAY_ANNOUNCEMENTS[@]}"
  scan punchline-abstraction "${PUNCHLINE_ABSTRACTIONS[@]}"

  # A paired parenthetical is one use, so a second dash in the same sentence
  # belongs to the first. Closing quotes and brackets may follow the full stop.
  # shellcheck disable=SC1112  # the curly quotes are the pattern, not syntax
  count excessive-em-dash '—(?:(?:(?![.!?]["”’)\]*_]*\s)[^—])*—)?' 3 "em dash uses" each
  # shellcheck disable=SC1112  # the curly quotes are the pattern, not syntax
  count curly-quotes '[“”‘’]' 0 "lines with curly quotes"
  count emoji-heading '^#{1,6} .*[\x{1F300}-\x{1FAFF}\x{2190}-\x{27BF}\x{FE0F}]' \
    0 "emoji headings"
  # Three consecutive capitalised words in a heading; "Signs of AI Writing"
  # does not match, because the lowercase "of" breaks the run.
  count title-case-heading '^#{1,6} ([A-Z][a-z]+ ){2,}[A-Z][a-z]+' 0 "Title Case headings"
  count bold-lead-in-list '^[[:space:]]*[-*] \*\*[^*]+\*\*:?' 4 "bold lead-in bullets"
  # Threshold 2 allows the pair of YAML frontmatter delimiters.
  count thematic-break '^-{3,}$' 2 "horizontal rules"
  # Arrows are left out: "38.6 → 45.8" is notation the caption rules recommend.
  count unicode-decoration '[•▪►]|[\x{1D400}-\x{1D7FF}]' 0 \
    "lines with Unicode bullets or maths-bold letters"

  scan superficial-ing "$ing_pattern"
  scan vague-attribution "$vague_pattern"
  scan rule-of-three "$triad_pattern"
}

if [[ $# -eq 0 ]]; then
  echo "Usage: prose-lint.sh <file ...>" >&2
  exit 1
fi

# Built before the scan, so a rule that fails to print stops the run instead of
# leaving a short rule list that reports a clean file.
rule_lines="$(set -e; rules)"

# PERL_BADLANG=0: an ssh client's LC_* names a locale this host may lack, and perl warns.
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PERL_BADLANG=0 perl "$script_dir/prose-lint-scan.pl" "$@" <<<"$rule_lines"
