"""Build assets/dictionaries/de-words.json from a CC0 German word list.

Why this exists: the German list used to come from the `dictionary-de`
npm package (igerman98), which is GPL-only. GPL content inside an app
sold through the App Store is a licensing conflict, so German now comes
from the Letterpress word list by atebits, which is public domain (CC0):
https://github.com/atebits/Words (Words/de.txt, LICENSE = CC0 1.0).

The raw list has ~1.65 million entries, most of them compounds
("Haustür", "Arbeitsplatz"). To keep the app small we drop any word of 8+
letters that is just two other listed words joined together (optionally
with a linking s / es / n / en). spellcheck.ts puts those compounds back
at check time by splitting German words into known parts, so nothing the
full list accepts gets flagged.

Usage (from frontend/):
    curl -L -o /tmp/de.txt https://raw.githubusercontent.com/atebits/Words/master/Words/de.txt
    python scripts/build-de-dictionary.py /tmp/de.txt
"""

import json
import re
import sys
from pathlib import Path

# Keep in step with GERMAN_LINKS / GERMAN_MIN_PART in src/lib/spellcheck.ts.
LINKS = ("", "s", "es", "n", "en")
MIN_PART = 3
WORD_RE = re.compile(r"[a-zà-ÿœß'\-]+")


def read_words(path):
    words = set()
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            w = line.strip().lower()
            if len(w) < 2 or any(c.isdigit() for c in w):
                continue
            if WORD_RE.fullmatch(w):
                words.add(w)
    return words


def is_two_part_compound(word, words):
    for i in range(MIN_PART, len(word) - MIN_PART + 1):
        if word[:i] not in words:
            continue
        rest = word[i:]
        for link in LINKS:
            tail = rest[len(link):]
            if rest.startswith(link) and len(tail) >= MIN_PART and tail in words:
                return True
    return False


def main():
    src = sys.argv[1]
    out = Path(__file__).resolve().parent.parent / "assets" / "dictionaries" / "de-words.json"
    words = read_words(src)
    keep = sorted(w for w in words if len(w) < 8 or not is_two_part_compound(w, words))
    out.write_text(json.dumps(keep, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"de: {len(words):,} words read, {len(keep):,} kept -> {out}")


if __name__ == "__main__":
    main()
