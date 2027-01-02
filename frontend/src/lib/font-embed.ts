// Fonts for web pages MEE draws itself: the editor, prints, PDFs and
// cover previews. Those pages can't see the fonts the app has loaded,
// so without this they asked Google for each one and fell back to a
// plain font whenever the phone was offline.
//
// The bundled files are the regular weight. Pages still link Google
// Fonts as well: online that adds the true bold and italic, offline the
// page slants and thickens the regular one itself.

import { Asset } from "expo-asset";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";

import { BUNDLED_FONTS } from "@/src/data/bundled-fonts";
import { listCustomFonts } from "@/src/lib/custom-fonts";

const cache = new Map<string, string>();
const KEEP = 12;

async function sourceOf(family: string): Promise<string | null> {
  const custom = (await listCustomFonts()).find((f) => f.family === family);
  if (!custom && !BUNDLED_FONTS[family]) return null;
  if (Platform.OS === "web") {
    return custom ? custom.uri : Asset.fromModule(BUNDLED_FONTS[family]).uri;
  }
  let uri = custom?.uri;
  if (!uri) {
    const asset = Asset.fromModule(BUNDLED_FONTS[family]);
    await asset.downloadAsync(); // copies out of the app; no network
    uri = asset.localUri ?? undefined;
  }
  if (!uri) return null;
  const b64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return `data:font/${/\.otf$/i.test(uri) ? "otf" : "ttf"};base64,${b64}`;
}

/** An @font-face rule that needs no network, or "" for a family MEE doesn't have. */
export async function fontFaceCss(family: string): Promise<string> {
  const hit = cache.get(family);
  if (hit !== undefined) return hit;
  let css = "";
  try {
    const src = await sourceOf(family);
    if (src) css = `@font-face{font-family:"${family}";src:url("${src}");font-display:block;}`;
  } catch {
    return ""; // try again next time
  }
  cache.set(family, css);
  if (cache.size > KEEP) cache.delete(cache.keys().next().value as string);
  return css;
}

/** Every family MEE can supply that is named somewhere in this HTML. */
export async function familiesIn(html: string): Promise<string[]> {
  const names = [...Object.keys(BUNDLED_FONTS), ...(await listCustomFonts()).map((f) => f.family)];
  const used = new Set<string>();
  // font-family: in styles, face= on old <font> tags.
  for (const m of html.matchAll(/font-family\s*:\s*([^;}<>]+)|\bface\s*=\s*"([^"]+)"/gi)) {
    const list = (m[1] ?? m[2]).toLowerCase();
    for (const n of names) if (list.includes(n.toLowerCase())) used.add(n);
  }
  return [...used];
}

/** Adds the fonts a full HTML page uses to the page itself. */
export async function withEmbeddedFonts(page: string): Promise<string> {
  const families = await familiesIn(page);
  const css = (await Promise.all(families.map(fontFaceCss))).filter(Boolean).join("\n");
  if (!css) return page;
  const at = page.search(/<\/head>/i);
  return at === -1 ? page : `${page.slice(0, at)}<style>${css}</style>${page.slice(at)}`;
}

/** Script that gives the editor page these fonts. Safe to run twice. */
export async function embedFontsScript(families: string[]): Promise<string> {
  const rules: Record<string, string> = {};
  for (const f of families) {
    const css = await fontFaceCss(f);
    if (css) rules[f] = css;
  }
  if (!Object.keys(rules).length) return "";
  return `(function(){try{var r=${JSON.stringify(rules)};Object.keys(r).forEach(function(f){
    var have=document.querySelectorAll('style[data-mee-font]');
    for(var i=0;i<have.length;i++){if(have[i].getAttribute('data-mee-font')===f)return;}
    var s=document.createElement('style');s.setAttribute('data-mee-font',f);s.textContent=r[f];document.head.appendChild(s);
  });}catch(e){}})();true;`;
}
