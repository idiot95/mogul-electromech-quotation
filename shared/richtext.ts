// Mogul Workspace · formatted text for line descriptions (shared by the browser and the Worker)
//
// A small, fixed subset of HTML: <b> <i> <u> <mark> (highlight) <br> and <span class="c-red|c-blue|c-green|c-orange">
// (text colour). Everything else is dropped (its text kept and escaped), so a stored description can never carry
// script, links, styles or attributes. The same sanitizer runs when saving (Worker) and before showing (browser).

export const COLORS = ["red", "blue", "green", "orange"] as const;
export type RichColor = (typeof COLORS)[number];

const SIMPLE = new Set(["b", "i", "u", "mark"]);
const ENTITY = /^&(amp|lt|gt|quot|#39|nbsp|#\d{1,6}|#x[0-9a-f]{1,6});/i;

const escapeText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Plain text → formatted text (no formatting; newlines become <br>). */
export const textToRich = (text: string) => escapeText(text).replace(/\r?\n/g, "<br>");

/** Keeps only the allowed tags, balances them and escapes everything else. */
export function sanitizeRich(input: string): string {
  const out: string[] = [];
  const open: string[] = []; // closing tags owed, innermost last
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^<>]*)>|<|>|&|[^<>&]+/g;
  for (let m: RegExpExecArray | null; (m = re.exec(input)); ) {
    const [tok, slash, rawName, attrs] = m;
    if (rawName === undefined) {
      // text, or a stray < > &
      if (tok === "<") out.push("&lt;");
      else if (tok === ">") out.push("&gt;");
      else if (tok === "&") {
        const ent = input.slice(m.index).match(ENTITY);
        out.push(ent ? ent[0] : "&amp;");
        if (ent) re.lastIndex = m.index + ent[0].length;
      } else out.push(tok.replace(/\r?\n/g, "<br>")); // a typed line break (the browser's editor writes one in some cases)
      continue;
    }
    let name = rawName.toLowerCase();
    if (name === "strong") name = "b";
    if (name === "em") name = "i";
    if (name === "br") {
      out.push("<br>");
      continue;
    }
    if (name === "div" || name === "p") {
      // a block (from the browser's editor) is a line of its own
      if (!slash && out.length && out[out.length - 1] !== "<br>") out.push("<br>");
      continue;
    }
    let open_tag: string | null = null;
    if (SIMPLE.has(name)) open_tag = `<${name}>`;
    else if (name === "span") {
      const cls = /\bclass\s*=\s*["']?c-([a-z]+)/i.exec(attrs || "")?.[1]?.toLowerCase();
      open_tag = cls && (COLORS as readonly string[]).includes(cls) ? `<span class="c-${cls}">` : "<span>";
    }
    if (!open_tag) continue; // any other tag: dropped, its text stays
    if (!slash) {
      out.push(open_tag);
      open.push(name);
    } else {
      const at = open.lastIndexOf(name);
      if (at < 0) continue; // closes nothing
      while (open.length > at) out.push(`</${open.pop()}>`);
    }
  }
  while (open.length) out.push(`</${open.pop()}>`);
  // plain <span> (no colour) carries nothing: unwrap it
  return out.join("").replace(/<span>((?:(?!<\/?span).)*)<\/span>/g, "$1").replace(/(<br>)+$/, "");
}

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");

/** Formatted text → plain text (for search, Excel, copy, orders). */
export const richToText = (html: string) => decode(sanitizeRich(html).replace(/<br>/g, "\n").replace(/<[^>]+>/g, ""));

/** True when the text uses any formatting (otherwise only the plain text is stored). */
export const hasFormatting = (html: string) => /<(b|i|u|mark|span)\b/.test(sanitizeRich(html));
