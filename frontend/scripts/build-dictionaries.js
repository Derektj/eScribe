// Build wordlist JSON files from bundled Hunspell dictionaries.
//
// We ship the raw Hunspell dic files with their affix flags. To keep
// the RN runtime tiny (no Buffer polyfill for nspell in Metro), we
// pre-expand them at build time using nspell and produce plain JSON
// arrays that spellcheck.ts can `require()` directly.
//
// Usage:  node scripts/build-dictionaries.js
//
// Runs once; outputs to /app/frontend/assets/dictionaries/{fr,es,pt}-words.json.

/* eslint-env node */
const fs = require("fs");
const path = require("path");

const OUT_DIR = path.join(__dirname, "..", "assets", "dictionaries");

const LANGS = [
  { code: "fr", pkg: "dictionary-fr" },
  { code: "es", pkg: "dictionary-es" },
  { code: "pt", pkg: "dictionary-pt" },
  // German is built by scripts/build-de-dictionary.py from a CC0 list
  // (dictionary-de is GPL-only, which clashes with App Store distribution).
  { code: "ru", pkg: "dictionary-ru" },
];

// Parse a Hunspell .dic file: skip the header (first line = count),
// take everything before "/" (affix flags) and normalise to lowercase.
// Drop tokens with digits, punctuation-only, or shorter than 2 chars.
function readDic(dicPath) {
  // All wooorm Hunspell dicts we ship declare SET UTF-8 in their .aff.
  const utf8 = fs.readFileSync(dicPath, "utf8");
  const lines = utf8.split(/\r?\n/);
  const out = new Set();
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith("#")) continue;
    const slash = line.indexOf("/");
    let word = slash >= 0 ? line.slice(0, slash) : line;
    word = word.trim().toLowerCase();
    if (word.length < 2) continue;
    if (/[0-9]/.test(word)) continue;
    if (!/^[a-zà-ÿœß\u0400-\u04FF'\-]+$/i.test(word)) continue;
    out.add(word);
  }
  return Array.from(out).sort();
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const { code, pkg } of LANGS) {
    const dicPath = path.join(
      __dirname,
      "..",
      "node_modules",
      pkg,
      "index.dic",
    );
    const words = readDic(dicPath);
    const outPath = path.join(OUT_DIR, `${code}-words.json`);
    fs.writeFileSync(outPath, JSON.stringify(words));
    console.log(`  → ${code}: ${words.length.toLocaleString()} words → ${outPath}`);
  }
  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
