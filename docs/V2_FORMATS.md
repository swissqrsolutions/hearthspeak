# Hearthspeak v2 — shared data formats (Kannada)

All content lives in content/kannada/. The build (tools/build.mjs) renders it into site/kannada/.
Kannada voices: edge-tts `kn-IN-SapnaNeural` (female) / `kn-IN-GaganNeural` (male), via the cached `tts()` helper in tools/audio/gen.py (import it, do not copy it).

## 1. Grammar & tips — content/kannada/grammar.yaml
```yaml
topics:
  - id: negation            # a-z, dash
    title: "Saying no: ಇಲ್ಲ, ಅಲ್ಲ, ಬೇಡ"
    intro: "1–3 short sentences (markdown)"
    points:
      - h: "ಇಲ್ಲ — 'not there / did not'"
        explain: "2–5 short sentences (markdown, English)"
        table:                # optional; rows of cells, first row = header
          - [Form, Kannada, English]
          - [...]
        examples:
          - kn: "ನಾನು ನಿನ್ನೆ ಬರಲಿಲ್ಲ."
            en: "I didn't come yesterday."
            from: "L3"         # optional: lesson where a similar line appears
    tips:                     # optional: short "trick" lines (markdown)
      - "..."
```
Audio per example: site/kannada/grammar/audio/<topic-id>-<pointIndex>-<exampleIndex>.mp3 (0-based), Sapna voice, rate -10%.

## 2. Core vocabulary — content/kannada/vocab/core.tsv
UTF-8, tab-separated, header row, one word per row, ordered by frequency rank:
`rank	kn	translit	en	pos	spoken	topic	ex_kn	ex_en`
- kn = standard written headword (no slang). spoken = common spoken Bengaluru form if different, else empty.
- translit = simple Latin transliteration (ISO-15919-lite, no diacritics needed: "mane", "baruttade").
- pos = noun | verb | adj | adv | pron | num | postp | conj | interj | particle
- topic = one of: people, family, home, food, body, health, time, numbers, nature, weather, city, travel, work, money, school, tech, news, feelings, actions, describing, grammar-words
- ex_kn / ex_en = one short natural modern sentence using the word, and its English.
Audio: site/kannada/vocab/audio/w<rank>.mp3 (headword) and e<rank>.mp3 (example), Sapna voice, rate -10%.

## 3. Videos — content/kannada/videos/<id>.yaml
```yaml
id: house-tour-bda       # a-z, dash; file name = id
youtube: lyq0EHjhb10
title: "A rental-income house in Bengaluru"
about: "1–3 sentences: what the video is, why it is useful (markdown)"
lines:
  - start: 0.0           # seconds in the video
    end: 6.1
    kn: "ಗೆಳೆಯರೆ, ಅಂಜನಾಪುರ ಫಿಫ್ತ್ ಜಿ ಬ್ಲಾಕ್‌ನಲ್ಲಿ ಇರುವಂತಹ ರೆಂಟಲ್ ಇನ್‌ಕಮ್ ಮನೆಯನ್ನು ತೋರಿಸೋಕೆ ಬಂದಿದ್ದೀನಿ."
    en: "Friends, I've come to show you a rental-income house in Anjanapura 5th G Block."
yourturn:                # 6–12 prompts to describe your own house the same way
  - en: "Say where the house is and which road leads to it."
    kn: "model answer in Kannada"
```
Word meanings for video lines: content/kannada/gloss/video-<id>.tsv (form<TAB>gloss), same format as the lesson gloss files.
Audio for "yourturn" model answers: site/kannada/videos/audio/<id>-yt<index>.mp3.
