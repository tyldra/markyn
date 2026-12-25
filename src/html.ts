import DOMPurify from "dompurify";
import MarkdownIt from "markdown-it";
import { emoji } from "./emoji";
import { matchMath, renderMath } from "./math";
import { codeLines, inlineCode } from "./mdx";
import { resolveMedia, resolveSrcset } from "./urls";

export interface RenderContext {
  readonly dir: string | null;
  readonly remoteImages: boolean;
  readonly mediaBase: string;
  /** The document is MDX, whose components are shown as code. */
  readonly mdx?: boolean;
}

const markdown = new MarkdownIt({ html: true, linkify: true });

/** Marks a formula for drawing after the HTML is cleaned. A document may write it too: harmless. */
const mathValues = ["markyn-math", "markyn-math-block"];
markdown.inline.ruler.before("escape", "math", (state, silent) => {
  if (state.src[state.pos] !== "$") return false;
  const math = matchMath(state.src.slice(state.pos, state.posMax));
  if (!math) return false;
  if (!silent) {
    const token = state.push("math", "data", 0);
    token.content = math.tex;
    token.info = math.display ? "markyn-math-block" : "markyn-math";
  }
  state.pos += math.length;
  return true;
});
/** `==marked==`, `H~2~O` and `x^2^`, whose inside is Markdown again. */
for (const [name, tag, pattern] of [
  ["highlight", "mark", /^==(?=[^\s=])([\s\S]*?[^\s=])==(?!=)/],
  ["subscript", "sub", /^~(?!~)([^~\s]+)~(?!~)/],
  ["superscript", "sup", /^\^([^^\s]+)\^/],
] as const) {
  markdown.inline.ruler.before("emphasis", name, (state, silent) => {
    const found = pattern.exec(state.src.slice(state.pos, state.posMax));
    if (!found?.[1]) return false;
    const { posMax } = state;
    const width = (found[0].length - found[1].length) / 2;
    const end = state.pos + found[0].length;
    if (!silent) {
      state.push(`${name}_open`, tag, 1);
      state.pos += width;
      state.posMax = end - width;
      state.md.inline.tokenize(state);
      state.push(`${name}_close`, tag, -1);
    }
    state.pos = end;
    state.posMax = posMax;
    return true;
  });
}
markdown.inline.ruler.before("emphasis", "emoji", (state, silent) => {
  const found = /^:([\w+-]+):/.exec(state.src.slice(state.pos, state.posMax));
  const picture = found?.[1] && emoji(found[1]);
  if (!found || !picture) return false;
  if (!silent) state.push("text", "", 0).content = picture;
  state.pos += found[0].length;
  return true;
});
markdown.inline.ruler.before("link", "footnote", (state, silent) => {
  const found = /^\[\^([^\]\s]+)\]/.exec(state.src.slice(state.pos, state.posMax));
  if (!found?.[1]) return false;
  if (!silent) state.push("footnote", "sup", 0).content = found[1];
  state.pos += found[0].length;
  return true;
});
markdown.renderer.rules.footnote = (tokens, index) => {
  const id = markdown.utils.escapeHtml(tokens[index]?.content ?? "");
  return `<sup data-footnote="${id}">${id}</sup>`;
};
markdown.renderer.rules.math = (tokens, index) => {
  const token = tokens[index];
  if (!token) return "";
  return `<data value="${token.info}">${markdown.utils.escapeHtml(token.content)}</data>`;
};

markdown.block.ruler.before(
  "fence",
  "math_block",
  (state, startLine, endLine, silent) => {
    const line = (index: number) => {
      const start = (state.bMarks[index] ?? 0) + (state.tShift[index] ?? 0);
      return state.src.slice(start, state.eMarks[index]).trimEnd();
    };
    const first = line(startLine);
    if (!first.startsWith("$$") || (state.sCount[startLine] ?? 0) - state.blkIndent >= 4) {
      return false;
    }
    const lines = [first.slice(2)];
    let next = startLine;
    if (first.length > 4 && first.endsWith("$$")) lines[0] = first.slice(2, -2);
    else if (first.includes("$$", 2)) return false;
    else {
      while (++next < endLine) {
        const text = line(next);
        lines.push(text.replace(/\$\$$/, ""));
        if (text.endsWith("$$")) break;
      }
    }
    if (silent) return true;
    const token = state.push("math", "data", 0);
    token.block = true;
    token.content = lines.join("\n");
    token.info = "markyn-math-block";
    state.line = Math.min(next + 1, endLine);
    return true;
  },
  { alt: ["paragraph", "blockquote", "list"] },
);
markdown.inline.ruler.before("escape", "mdx_inline", (state, silent) => {
  const length = inlineCode(state.src.slice(state.pos, state.posMax));
  if (length === 0) return false;
  if (!silent) {
    state.push("code_inline", "code", 0).content = state.src.slice(state.pos, state.pos + length);
  }
  state.pos += length;
  return true;
});
markdown.block.ruler.before(
  "fence",
  "mdx_block",
  (state, startLine, endLine, silent) => {
    const count = codeLines((index) => {
      const line = startLine + index;
      if (line >= endLine) return undefined;
      return state.src.slice(state.bMarks[line], state.eMarks[line]).slice(state.blkIndent);
    });
    if (count === 0) return false;
    if (silent) return true;
    const token = state.push("fence", "code", 0);
    token.info = "jsx";
    token.content = state.getLines(startLine, startLine + count, state.blkIndent, true);
    token.map = [startLine, startLine + count];
    state.line = startLine + count;
    return true;
  },
  { alt: ["paragraph"] },
);
const mdxRules = ["mdx_inline", "mdx_block"];
/** In MDX, indented text is text and a tag alone in its line is a component. */
const markdownRules = ["code", "html_block"];
let isReadingMdx = true;
function readMdx(on: boolean): void {
  if (on === isReadingMdx) return;
  isReadingMdx = on;
  markdown.enable(on ? mdxRules : markdownRules);
  markdown.disable(on ? markdownRules : mdxRules);
}
readMdx(false);
// Class and style attributes are dropped below; these carry what they said.
markdown.renderer.rules.fence = (tokens, index) => {
  const token = tokens[index];
  if (!token) return "";
  const { escapeHtml } = markdown.utils;
  const language = token.info.trim().split(/\s+/)[0] ?? "";
  return `<pre><code data-language="${escapeHtml(language)}">${escapeHtml(token.content)}</code></pre>\n`;
};
markdown.core.ruler.push("table_align", (state) => {
  for (const token of state.tokens) {
    const align = /text-align:(\w+)/.exec(String(token.attrGet("style") ?? ""))?.[1];
    if (align) token.attrs = [["align", align]];
  }
});

/**
 * Markdown or HTML from the document as safe DOM. The document is untrusted: scripts, event
 * handlers, frames, forms and styles are dropped before anything reaches the page.
 */
export function renderFragment(
  source: string,
  context: RenderContext,
  { inline = false, drawMath = true } = {},
): DocumentFragment {
  readMdx(context.mdx ?? false);
  const html = inline ? markdown.renderInline(source) : markdown.render(source);
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["style", "form", "input", "button", "textarea", "select", "dialog"],
    FORBID_ATTR: ["style", "class"],
    SANITIZE_NAMED_PROPS: true,
  });
  if (!fragment) throw new Error("The page could not make a document fragment");
  for (const element of fragment.querySelectorAll("[src], [srcset], [poster]")) {
    for (const name of ["src", "poster"]) {
      const value = element.getAttribute(name);
      if (value === null) continue;
      const url = resolveMedia(value, context.dir, context.remoteImages, context.mediaBase);
      if (url) element.setAttribute(name, url);
      else element.removeAttribute(name);
    }
    const srcset = element.getAttribute("srcset");
    if (srcset !== null) {
      const resolved = resolveSrcset(srcset, context.dir, context.remoteImages, context.mediaBase);
      if (resolved) element.setAttribute("srcset", resolved);
      else element.removeAttribute("srcset");
    }
  }
  if (drawMath) {
    for (const { element, tex, display } of formulas(fragment)) {
      renderMath(element, tex, display, () => element.dispatchEvent(new Event("load")));
    }
  }
  return fragment;
}

/** The formulas in a rendered fragment that are still to be drawn. */
export function formulas(
  parent: ParentNode,
): { element: HTMLElement; tex: string; display: boolean }[] {
  return [...parent.querySelectorAll<HTMLElement>("data[value]")].flatMap((element) => {
    const kind = mathValues.indexOf(element.getAttribute("value") ?? "");
    return kind < 0 ? [] : [{ element, tex: element.textContent ?? "", display: kind === 1 }];
  });
}

/** Decodes one character reference, such as `&nbsp;`. */
export function decodeEntity(entity: string): string {
  return markdown.utils.unescapeAll(entity);
}

const voidElements = new Set(
  "area base br col embed hr img input link meta param source track wbr".split(" "),
);
/** Elements whose end tag HTML lets authors leave out. */
const optionalEnd = new Set("p li dt dd tr td th thead tbody tfoot option colgroup".split(" "));

/** Whether HTML leaves an element open, so what follows belongs inside it. */
export function leavesElementOpen(html: string): boolean {
  const open: string[] = [];
  const text = html.replace(/<!--[\s\S]*?-->/g, "");
  for (const match of text.matchAll(/<(\/?)([a-zA-Z][\w-]*)(?:"[^"]*"|'[^']*'|[^'">])*>/g)) {
    const name = (match[2] ?? "").toLowerCase();
    if (voidElements.has(name) || match[0].endsWith("/>")) continue;
    if (match[1] === "") open.push(name);
    else {
      const index = open.lastIndexOf(name);
      if (index >= 0) open.length = index;
    }
  }
  return open.some((name) => !optionalEnd.has(name));
}
