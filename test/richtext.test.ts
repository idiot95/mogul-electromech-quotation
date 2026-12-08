import { describe, expect, it } from "vitest";
import { hasFormatting, richToText, sanitizeRich, textToRich } from "../shared/richtext";

describe("formatted descriptions", () => {
  it("keeps bold, italic, underline, highlight, colours and line breaks", () => {
    const html = 'Carbon <b>brush</b> <i>25x32</i> <u>grade</u> <mark>EG</mark> <span class="c-red">urgent</span><br>Make: HC';
    expect(sanitizeRich(html)).toBe(html);
  });

  it("maps the browser editor's tags to the same few", () => {
    expect(sanitizeRich("<strong>a</strong><em>b</em>")).toBe("<b>a</b><i>b</i>");
    expect(sanitizeRich("line 1<div>line 2</div><div>line 3</div>")).toBe("line 1<br>line 2<br>line 3");
  });

  it("drops anything that could run or style", () => {
    const evil = [
      '<script>alert(1)</script>',
      '<img src=x onerror="alert(1)">',
      '<a href="javascript:alert(1)">x</a>',
      '<b onmouseover="alert(1)">x</b>',
      '<span style="background:url(javascript:alert(1))" class="c-red">x</span>',
      '<span class="c-red" onclick="alert(1)">x</span>',
      '<svg><script>alert(1)</script></svg>',
      '<iframe src="https://evil"></iframe>',
      '<!-- <script> -->',
    ];
    for (const e of evil) {
      const out = sanitizeRich(e);
      expect(out).not.toMatch(/<(script|img|a|svg|iframe)\b/i);
      expect(out).not.toMatch(/\son\w+=|style=|href=|src=/i);
    }
    expect(sanitizeRich('<span class="c-red" onclick="x()">t</span>')).toBe('<span class="c-red">t</span>');
    expect(sanitizeRich('<span class="c-purple">t</span>')).toBe("t");
  });

  it("turns typed line breaks into <br>", () => {
    expect(sanitizeRich("line 1\nline <b>2</b>")).toBe("line 1<br>line <b>2</b>");
  });

  it("escapes stray angle brackets and keeps entities", () => {
    expect(sanitizeRich("size < 5 mm & > 2")).toBe("size &lt; 5 mm &amp; &gt; 2");
    expect(sanitizeRich("a &amp; b &lt;c&gt;")).toBe("a &amp; b &lt;c&gt;");
  });

  it("closes what was left open and ignores closers that close nothing", () => {
    expect(sanitizeRich("<b>bold <i>both")).toBe("<b>bold <i>both</i></b>");
    expect(sanitizeRich("x</b>y")).toBe("xy");
    expect(sanitizeRich("<b>a<i>b</b>c")).toBe("<b>a<i>b</i></b>c");
  });

  it("converts to and from plain text", () => {
    expect(richToText('<b>Carbon</b> &lt;brush&gt;<br><span class="c-red">Make</span> &amp; size')).toBe("Carbon <brush>\nMake & size");
    expect(textToRich("a < b\nc & d")).toBe("a &lt; b<br>c &amp; d");
    expect(richToText(textToRich("x <y> & z\nnext"))).toBe("x <y> & z\nnext");
  });

  it("tells formatted text from plain text", () => {
    expect(hasFormatting(textToRich("plain\ntext"))).toBe(false);
    expect(hasFormatting("<b>x</b>")).toBe(true);
    expect(hasFormatting("<span>x</span>")).toBe(false);
  });
});
