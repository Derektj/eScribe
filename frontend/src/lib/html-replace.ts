// Find and replace inside a document's HTML. Only the words the reader
// sees are searched: tags, attributes and entities are never touched.

import { decodeEntities, escapeHtml } from "@/src/lib/html-entities";

// Comments, style/script blocks and tags (a ">" inside quotes does not
// end a tag). Everything between matches is visible text.
const MARKUP =
  /<!--[\s\S]*?-->|<(style|script)\b[\s\S]*?<\/\1\s*>|<\/?[a-zA-Z](?:"[^"]*"|'[^']*'|[^'">]+)*>/gi;

// Letters, digits and combining marks in the languages MEE checks.
// \b and \w only know English letters.
const WORD =
  "A-Za-z0-9_\u00C0-\u024F\u0300-\u036F\u0400-\u052F\u0900-\u0963\u0966-\u097F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF";
const WORD_CHAR = new RegExp(`[${WORD}]`);

export type ReplaceOptions = { caseSensitive?: boolean; wholeWord?: boolean };

function replaceInText(
  raw: string,
  find: RegExp,
  replacement: string | null,
  wholeWord: boolean,
): { text: string; count: number } {
  // Decode while remembering where each character came from, so the
  // parts that don't match stay exactly as they were.
  const starts: number[] = [];
  let plain = "";
  const unit = /&(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z]{2,8});|[\s\S]/g;
  let m: RegExpExecArray | null;
  while ((m = unit.exec(raw))) {
    const ch = decodeEntities(m[0]).replace(/\u00a0/g, " ");
    for (let i = 0; i < ch.length; i++) starts.push(m.index);
    plain += ch;
  }
  starts.push(raw.length);

  let out = "";
  let from = 0;
  let count = 0;
  find.lastIndex = 0;
  while ((m = find.exec(plain))) {
    const at = m.index;
    const end = at + m[0].length;
    if (
      wholeWord &&
      ((at > 0 && WORD_CHAR.test(plain[at - 1])) ||
        (end < plain.length && WORD_CHAR.test(plain[end])))
    ) {
      continue;
    }
    count += 1;
    if (replacement !== null) {
      out += raw.slice(from, starts[at]) + replacement;
      from = starts[end];
    }
  }
  return { text: out + raw.slice(from), count };
}

function run(html: string, find: string, replacement: string | null, opts: ReplaceOptions) {
  if (!html || !find) return { html, count: 0 };
  const source = find
    .replace(/\u00a0/g, " ")
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(source, opts.caseSensitive ? "g" : "gi");
  const safe = replacement === null ? null : escapeHtml(replacement);
  let out = "";
  let count = 0;
  let from = 0;
  const text = (s: string) => {
    const r = replaceInText(s, re, safe, !!opts.wholeWord);
    count += r.count;
    return r.text;
  };
  for (const m of html.matchAll(MARKUP)) {
    if (m.index > from) out += text(html.slice(from, m.index));
    out += m[0];
    from = m.index + m[0].length;
  }
  out += text(html.slice(from));
  return { html: out, count };
}

export function countInHtml(html: string, find: string, opts: ReplaceOptions = {}): number {
  return run(html, find, null, opts).count;
}

export function replaceInHtml(
  html: string,
  find: string,
  replacement: string,
  opts: ReplaceOptions = {},
): { html: string; count: number } {
  return run(html, find, replacement, opts);
}
