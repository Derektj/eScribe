// Cleans HTML that comes from outside MEE (imported files) before it
// goes into the editor. The editor is a web page, so without this an
// imported file could run its own code inside it.
//
// Works from a list of what is allowed. Every tag is rebuilt from its
// parsed parts, so odd markup can't slip through in its original form.

import { decodeEntities, escapeHtml } from "@/src/lib/html-entities";

const words = (s: string) => new Set(s.split(" "));

const TAGS = words(
  "a abbr address article aside b blockquote br caption center cite code col colgroup dd del details dfn div dl dt em " +
    "figcaption figure font footer h1 h2 h3 h4 h5 h6 header hr i img input ins kbd label li main mark nav ol p pre q " +
    "s samp section small span strike strong sub summary sup table tbody td tfoot th thead time tr tt u ul var wbr " +
    "svg g defs path rect circle ellipse line polyline polygon text tspan lineargradient radialgradient stop clippath mask pattern symbol",
);

// Dropped together with everything inside them.
const DROP_WITH_CONTENT = words(
  "script style iframe object embed noscript template title textarea select option audio video applet frameset noembed " +
    "noframes xmp math foreignobject animate animatetransform animatemotion set",
);

const ATTRS = words(
  "class id style title dir lang align valign width height border cellpadding cellspacing colspan rowspan span scope " +
    "start type value reversed checked disabled color face size bgcolor alt href src contenteditable open datetime " +
    "viewbox xmlns d x y x1 y1 x2 y2 cx cy r rx ry points fill stroke transform opacity offset fx fy dx dy " +
    "fill-rule fill-opacity clip-rule clip-path stroke-width stroke-linecap stroke-linejoin stroke-dasharray " +
    "stroke-dashoffset stroke-opacity stroke-miterlimit stop-color stop-opacity text-anchor font-family font-size " +
    "font-weight font-style letter-spacing dominant-baseline gradientunits gradienttransform patternunits " +
    "patterntransform clippathunits maskunits preserveaspectratio role",
);

// SVG names are case sensitive when the page is parsed again.
const SVG_CASE: Record<string, string> = {
  lineargradient: "linearGradient",
  radialgradient: "radialGradient",
  clippath: "clipPath",
  viewbox: "viewBox",
  gradientunits: "gradientUnits",
  gradienttransform: "gradientTransform",
  patternunits: "patternUnits",
  patterntransform: "patternTransform",
  clippathunits: "clipPathUnits",
  maskunits: "maskUnits",
  preserveaspectratio: "preserveAspectRatio",
};
const proper = (name: string) => SVG_CASE[name] ?? name;

// Browsers ignore control characters and spaces inside a scheme.
const compact = (url: string) => url.replace(/[\u0000-\u0020\u007f-\u00a0]/g, "");

function safeLink(url: string): boolean {
  const u = compact(url);
  return /^(https?:|mailto:|tel:|#)/i.test(u) || !/^[^/?#]*:/.test(u);
}

function safeImage(url: string): boolean {
  return /^(https?:|data:image\/(png|jpe?g|gif|webp|bmp|svg\+xml)[;,])/i.test(compact(url));
}

function safeStyle(css: string): string {
  return css
    .split(/;(?![^(]*\))/)
    .filter((rule) => {
      const r = rule.replace(/\/\*[\s\S]*?\*\//g, "").toLowerCase();
      if (/[\\]|expression\(|javascript:|-moz-binding|behavior:/.test(r)) return false;
      if (/position\s*:\s*(fixed|sticky)/.test(r)) return false;
      for (const m of r.matchAll(/url\(\s*["']?([^)"']*)/g)) {
        if (!safeImage(m[1]) && !m[1].startsWith("#")) return false;
      }
      return true;
    })
    .join(";");
}

function cleanAttrs(tag: string, raw: string): string {
  let out = "";
  const seen = new Set<string>();
  for (const m of raw.matchAll(
    /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g,
  )) {
    const name = m[1].toLowerCase();
    if (seen.has(name)) continue;
    const mine = /^(data-mee-[a-z0-9-]+|aria-[a-z]+)$/.test(name);
    if (!mine && !ATTRS.has(name)) continue;
    let value = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
    if (name === "href" && (tag !== "a" || !safeLink(value))) continue;
    if (name === "src" && (tag !== "img" || !safeImage(value))) continue;
    if (name === "style") value = safeStyle(value);
    seen.add(name);
    out += ` ${proper(name)}="${escapeHtml(value)}"`;
  }
  return out;
}

/** Only the writing itself: no <head>, no page wrapper. */
function bodyOf(html: string): string {
  const open = /<body\b(?:"[^"]*"|'[^']*'|[^'">]+)*>/i.exec(html);
  if (!open) return html.replace(/<head\b[\s\S]*?<\/head\s*>/i, "");
  const rest = html.slice(open.index + open[0].length);
  const close = rest.toLowerCase().lastIndexOf("</body");
  return close === -1 ? rest : rest.slice(0, close);
}

export function sanitizeImportedHtml(input: string): string {
  const html = bodyOf(input);
  const token =
    /<!--[\s\S]*?(?:-->|$)|<[!?][^>]*>|<(\/?)([a-zA-Z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^'">]+)*)>?/g;
  const text = (s: string) => s.replace(/</g, "&lt;");
  let out = "";
  let from = 0;
  let m: RegExpExecArray | null;
  while ((m = token.exec(html))) {
    out += text(html.slice(from, m.index));
    from = token.lastIndex;
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    const closing = m[1] === "/";
    if (DROP_WITH_CONTENT.has(tag)) {
      if (closing || /\/\s*$/.test(m[3])) continue;
      const end = new RegExp(`</${tag}[^>]*>`, "ig");
      end.lastIndex = from;
      const stop = end.exec(html);
      // Never closed: a browser would swallow the rest, but the writer
      // would lose their text. Drop only the tag.
      if (stop) from = token.lastIndex = end.lastIndex;
      continue;
    }
    if (!TAGS.has(tag)) continue;
    if (closing) {
      out += `</${proper(tag)}>`;
      continue;
    }
    if (tag === "input" && !/\btype\s*=\s*["']?checkbox/i.test(m[3])) continue;
    const selfClose = /\/\s*$/.test(m[3]) ? "/" : "";
    out += `<${proper(tag)}${cleanAttrs(tag, m[3])}${selfClose}>`;
  }
  return (out + text(html.slice(from))).trim();
}
