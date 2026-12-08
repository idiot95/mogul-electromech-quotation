import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Tooltip } from "@mantine/core";
import { IconBold, IconClearFormatting, IconHighlight, IconItalic, IconUnderline } from "@tabler/icons-react";
import { COLORS, richToText, sanitizeRich, type RichColor } from "../../../../shared/richtext";

// Colours as the editor applies them (and the CSS shows them, see .c-* in styles.css).
const HEX: Record<RichColor, string> = { red: "#c92a2a", blue: "#1f3fae", green: "#2b8a3e", orange: "#d9480f" };
const HIGHLIGHT = "#fff3a3";

const toHex = (c: string) => {
  const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!m) return c.toLowerCase();
  if (m[4] !== undefined && Number(m[4]) === 0) return "transparent";
  return "#" + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("");
};
const colorName = (c: string): RichColor | null => (Object.entries(HEX).find(([, h]) => h === toHex(c))?.[0] as RichColor) ?? null;

interface Marks {
  b: boolean;
  i: boolean;
  u: boolean;
  mark: boolean;
  color: RichColor | null;
}

/** The formatting that applies to a text node: for each mark the nearest element that says something decides. */
function marksOf(node: Node, root: HTMLElement): Marks {
  const found: Partial<Marks> = {};
  for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
    const tag = el.tagName.toLowerCase();
    const st = el.style;
    if (found.b === undefined) {
      if (tag === "b" || tag === "strong") found.b = true;
      else if (st.fontWeight) found.b = st.fontWeight === "bold" || Number(st.fontWeight) >= 600;
    }
    if (found.i === undefined) {
      if (tag === "i" || tag === "em") found.i = true;
      else if (st.fontStyle) found.i = st.fontStyle === "italic";
    }
    if (found.u === undefined) {
      if (tag === "u") found.u = true;
      else if (st.textDecorationLine || st.textDecoration) found.u = (st.textDecorationLine || st.textDecoration).includes("underline");
    }
    if (found.mark === undefined) {
      if (st.backgroundColor) found.mark = toHex(st.backgroundColor) !== "transparent";
      else if (tag === "mark") found.mark = true;
    }
    if (found.color === undefined) {
      const cls = [...el.classList].find((c) => c.startsWith("c-"))?.slice(2);
      if (st.color) found.color = colorName(st.color);
      else if (tag === "font" && el.getAttribute("color")) found.color = colorName(el.getAttribute("color")!);
      else if (cls && (COLORS as readonly string[]).includes(cls)) found.color = cls as RichColor;
    }
  }
  return { b: !!found.b, i: !!found.i, u: !!found.u, mark: !!found.mark, color: found.color ?? null };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/ /g, " ");

/** Whatever the browser's editor produced → our few tags: runs of text with the same formatting, and line breaks. */
export function editorToRich(root: HTMLElement): string {
  const runs: ({ br: true } | { text: string; m: Marks })[] = [];
  const same = (a: Marks, b: Marks) => a.b === b.b && a.i === b.i && a.u === b.u && a.mark === b.mark && a.color === b.color;
  const walk = (n: Node, first: boolean) => {
    if (n.nodeType === Node.TEXT_NODE) {
      const text = n.textContent || "";
      if (!text) return;
      const m = marksOf(n, root);
      const last = runs[runs.length - 1];
      if (last && "text" in last && same(last.m, m)) last.text += text;
      else runs.push({ text, m });
      return;
    }
    if (!(n instanceof HTMLElement)) return;
    const tag = n.tagName.toLowerCase();
    if (tag === "br") return void runs.push({ br: true });
    if ((tag === "div" || tag === "p") && !first) runs.push({ br: true }); // a block from the editor is a new line
    n.childNodes.forEach((c, i) => walk(c, i === 0));
  };
  root.childNodes.forEach((c, i) => walk(c, i === 0));
  const html = runs
    .map((r) => {
      if ("br" in r) return "<br>";
      let s = esc(r.text);
      if (r.m.color) s = `<span class="c-${r.m.color}">${s}</span>`;
      if (r.m.mark) s = `<mark>${s}</mark>`;
      if (r.m.u) s = `<u>${s}</u>`;
      if (r.m.i) s = `<i>${s}</i>`;
      if (r.m.b) s = `<b>${s}</b>`;
      return s;
    })
    .join("");
  return sanitizeRich(html);
}

/** Our stored form → the form the browser's editor works with (highlight and colour as inline styles, so its commands can turn them off). */
const toEditor = (html: string) =>
  sanitizeRich(html)
    .replace(/<mark>/g, `<span style="background-color: ${HIGHLIGHT}">`)
    .replace(/<\/mark>/g, "</span>")
    .replace(/<span class="c-([a-z]+)">/g, (_, c: RichColor) => `<span style="color: ${HEX[c] ?? "inherit"}">`);

/**
 * The description cell while it is being edited. Formatting bar appears above a selection only.
 * Enter is left to the grid (it saves and moves down); Shift/Alt+Enter starts a new line.
 */
export function RichEditor(props: { html: string; onChange: (html: string, text: string) => void; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ x: number; y: number; state: Marks } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current!;
    el.innerHTML = toEditor(props.html);
    document.execCommand("styleWithCSS", false, "false");
    el.focus({ preventScroll: true });
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const emit = () => {
    const html = editorToRich(ref.current!);
    props.onChange(html, richToText(html));
  };

  // show the bar for a non-empty selection inside this editor
  useEffect(() => {
    const onSel = () => {
      const sel = getSelection();
      const el = ref.current;
      if (!sel || !el || !sel.rangeCount || sel.isCollapsed || !el.contains(sel.getRangeAt(0).commonAncestorContainer)) return setBar(null);
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (!rect.width && !rect.height) return setBar(null);
      const anchor = sel.anchorNode?.nodeType === Node.TEXT_NODE ? sel.anchorNode : sel.anchorNode?.firstChild || sel.anchorNode;
      setBar({ x: rect.left + rect.width / 2, y: rect.top, state: anchor ? marksOf(anchor, el) : { b: false, i: false, u: false, mark: false, color: null } });
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  }, []);

  const exec = (cmd: string, value?: string) => {
    document.execCommand(cmd, false, value);
    emit();
    document.dispatchEvent(new Event("selectionchange"));
  };

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Enter" && (e.shiftKey || e.altKey)) {
      e.preventDefault();
      document.execCommand("insertLineBreak");
      emit();
    }
  }

  function onPaste(e: ClipboardEvent<HTMLDivElement>) {
    const text = e.clipboardData.getData("text/plain");
    if (/[\t\n]/.test(text.replace(/\r?\n$/, ""))) return; // several cells or lines: the grid's paste takes it
    e.preventDefault(); // pasted text comes in plain, without the source's fonts and colours
    document.execCommand("insertText", false, text.replace(/\r?\n$/, ""));
  }

  const btn = (label: string, on: boolean, onClick: () => void, icon: React.ReactNode) => (
    <Tooltip key={label} label={label} withinPortal={false} position="top" openDelay={400}>
      <button type="button" className={"rt-btn" + (on ? " on" : "")} aria-label={label} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
        {icon}
      </button>
    </Tooltip>
  );

  return (
    <>
      <div
        ref={ref}
        data-editor
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Description"
        className={(props.className || "") + " rich-editor"}
        onInput={emit}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
      />
      {bar &&
        createPortal(
          <div data-lg-pop className="rt-bar" style={{ left: bar.x, top: bar.y }} onMouseDown={(e) => e.preventDefault()}>
            {btn("Bold (Ctrl+B)", bar.state.b, () => exec("bold"), <IconBold size={16} stroke={2.2} />)}
            {btn("Italic (Ctrl+I)", bar.state.i, () => exec("italic"), <IconItalic size={16} stroke={2.2} />)}
            {btn("Underline (Ctrl+U)", bar.state.u, () => exec("underline"), <IconUnderline size={16} stroke={2.2} />)}
            {btn("Highlight", bar.state.mark, () => exec("hiliteColor", bar.state.mark ? "transparent" : HIGHLIGHT), <IconHighlight size={16} stroke={2} />)}
            <span className="rt-sep" />
            {COLORS.map((c) =>
              btn(c[0].toUpperCase() + c.slice(1), bar.state.color === c, () => exec("foreColor", bar.state.color === c ? "#1d1d1d" : HEX[c]), <span className="rt-dot" style={{ background: HEX[c] }} />),
            )}
            <span className="rt-sep" />
            {btn("Clear formatting", false, () => {
              exec("removeFormat");
              exec("hiliteColor", "transparent");
            }, <IconClearFormatting size={16} stroke={2} />)}
          </div>,
          document.body,
        )}
    </>
  );
}
