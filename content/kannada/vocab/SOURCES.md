# Vocabulary sources

## Frequency source
Leipzig Corpora Collection, `kan_wikipedia_2021_300K` (Kannada Wikipedia, 300K sentences, ~3.2M tokens, 505K distinct forms).
Download: https://downloads.wortschatz-leipzig.de/corpora/kan_wikipedia_2021_300K.tar.gz
Licence: Creative Commons Attribution 4.0 (CC BY 4.0) - free use with attribution to the Leipzig Corpora Collection / Wortschatz Leipzig.
Other sources checked: FrequencyWords (hermitdave) has no Kannada; Leipzig has no Kannada news/web lists (only Wikipedia).

## Weakness of the source
Wikipedia is encyclopedic, written-register Kannada: names, places, science and history words are over-represented, and everyday words (kitchen, body, family, feelings) are under-represented.

## How candidates were built
1. Word forms (Kannada script only, no digits) were mapped to lemmas with a rule-based suffix stripper (case endings, plural, verb tense/participle endings, a table of irregular verbs) with corpus-support checks; frequencies of all forms of a lemma were summed and lemmas re-ranked. There is no real lemmatiser for Kannada, so this is approximate (some wrong merges, e.g. ಹಾಗಿದ್ದರೂ grouped under ಹಾಗು).
2. Removed: Latin script, numbers, one-letter junk, forms ending in virama (mostly English loans/names), inflected verb forms, glued suffix stems, proper names and places (only ಬೆಂಗಳೂರು, ಕರ್ನಾಟಕ, ಭಾರತ, ಕನ್ನಡ kept).
3. Ranks 1-1000 (core.tsv) were hand-built: corpus-frequent words plus everyday words the corpus under-ranks. Their rank is a blend, sqrt(my everyday-importance position x corpus rank), so corpus words move up, and daily words not in the corpus are placed by importance (note `core:added-everyday` in candidates.tsv).
4. Ranks 1001-5000 (candidates.tsv): `corpus` = frequency-ranked and hand-reviewed for names/junk; `corpus-auto` = frequency-ranked with automatic filters only (NOT yet reviewed, expect some names, rare literary or technical words and wrong lemma shapes); `added:daily` = everyday words added (kitchen, household, vegetables, body, health, work, school, tech, animals), kept only if they occur in the corpus or were hand-rescued, spread across ranks ~1300-4700 by importance. source_freq is the summed corpus frequency of the lemma's forms (empty if the word was added without a corpus count).
5. English meanings and examples for core.tsv were written by hand (model knowledge); doubtful ones were checked against alar.ink (V. Krishna Kannada-English dictionary, open licence), see UNSURE.md.
