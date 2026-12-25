import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { styleTags, tags as t } from "@lezer/highlight";
import type { MarkdownConfig } from "@lezer/markdown";
import { matchMath } from "./math";
import { mdx } from "./mdx";

/** YAML between `---` lines at the very top of a file. */
const frontMatter: MarkdownConfig = {
  defineNodes: [{ name: "FrontMatter", block: true }],
  parseBlock: [
    {
      name: "FrontMatter",
      before: "HorizontalRule",
      parse(cx, line) {
        if (cx.lineStart !== 0 || !/^---\s*$/.test(line.text)) return false;
        if (!/^[\w"'-][^:]*:|^#/.test(cx.peekLine())) return false;
        while (cx.nextLine()) {
          if (/^(---|\.\.\.)\s*$/.test(line.text)) {
            cx.addElement(cx.elt("FrontMatter", 0, cx.lineStart + line.text.length));
            cx.nextLine();
            return true;
          }
        }
        cx.addElement(cx.elt("FrontMatter", 0, cx.prevLineEnd()));
        return true;
      },
    },
  ],
};

/** `$x$` in a line, and `$$` blocks. */
const math: MarkdownConfig = {
  defineNodes: [
    { name: "InlineMath", style: t.special(t.content) },
    { name: "BlockMath", block: true, style: t.special(t.content) },
  ],
  parseInline: [
    {
      name: "InlineMath",
      before: "Escape",
      parse(cx, next, position) {
        if (next !== 36) return -1;
        const found = matchMath(cx.slice(position, cx.end));
        return found ? cx.addElement(cx.elt("InlineMath", position, position + found.length)) : -1;
      },
    },
  ],
  parseBlock: [
    {
      name: "BlockMath",
      before: "FencedCode",
      parse(cx, line) {
        if (!line.text.startsWith("$$", line.pos)) return false;
        const from = cx.lineStart + line.pos;
        const rest = line.text.slice(line.pos + 2).trimEnd();
        if (rest.endsWith("$$") && rest.length > 2) {
          cx.addElement(cx.elt("BlockMath", from, cx.lineStart + line.text.trimEnd().length));
          cx.nextLine();
          return true;
        }
        if (rest.includes("$$")) return false;
        while (cx.nextLine()) {
          if (line.text.trimEnd().endsWith("$$")) {
            cx.addElement(cx.elt("BlockMath", from, cx.lineStart + line.text.trimEnd().length));
            cx.nextLine();
            return true;
          }
        }
        cx.addElement(cx.elt("BlockMath", from, cx.prevLineEnd()));
        return true;
      },
      endLeaf: (_, line) => line.text.startsWith("$$", line.pos),
    },
  ],
};

/** `==highlighted==` text. */
const mark = { resolve: "Highlight", mark: "HighlightMark" };
const highlighted: MarkdownConfig = {
  defineNodes: [{ name: "Highlight" }, { name: "HighlightMark", style: t.processingInstruction }],
  parseInline: [
    {
      name: "Highlight",
      after: "Emphasis",
      parse(cx, next, position) {
        if (next !== 61 || cx.char(position + 1) !== 61 || cx.char(position + 2) === 61) return -1;
        const isSpace = (text: string) => text.trim() === "";
        const opens = !isSpace(cx.slice(position + 2, Math.min(position + 3, cx.end)));
        const closes = position > cx.offset && !isSpace(cx.slice(position - 1, position));
        return cx.addDelimiter(mark, position, position + 2, opens, closes);
      },
    },
  ],
};

/** `[^1]` in the text and `[^1]: …` where the note itself is. */
const footnotes: MarkdownConfig = {
  defineNodes: [
    { name: "FootnoteReference", style: t.link },
    { name: "FootnoteLabel", style: t.link },
  ],
  parseInline: [
    {
      name: "FootnoteReference",
      before: "Link",
      parse(cx, next, position) {
        if (next !== 91 || cx.char(position + 1) !== 94) return -1;
        const found = /^\[\^[^\]\s]+\](:[ \t]*)?/.exec(cx.slice(position, cx.end));
        if (!found) return -1;
        const isLabel = found[1] !== undefined && position === cx.offset;
        const length = isLabel ? found[0].length : found[0].indexOf("]") + 1;
        const name = isLabel ? "FootnoteLabel" : "FootnoteReference";
        return cx.addElement(cx.elt(name, position, position + length));
      },
    },
  ],
  parseBlock: [
    {
      // Otherwise `[^1]: word` is taken for the address of a link.
      name: "Footnote",
      before: "LinkReference",
      leaf: (_, leaf) =>
        /^\[\^[^\]\s]+\]:/.test(leaf.content)
          ? {
              nextLine: () => false,
              finish(cx, leaf) {
                const inline = cx.parser.parseInline(leaf.content, leaf.start);
                const end = leaf.start + leaf.content.length;
                cx.addLeafElement(leaf, cx.elt("Paragraph", leaf.start, end, inline));
                return true;
              },
            }
          : null,
    },
  ],
};

/** An emoji name reads as text, not as code. */
const plainEmoji: MarkdownConfig = { props: [styleTags({ Emoji: t.content })] };

const highlight = HighlightStyle.define([
  // Classes, as only source mode colors these; the preview draws its own.
  { tag: t.processingInstruction, class: "md-source-mark" },
  { tag: t.heading, class: "md-source-heading" },
  { tag: [t.keyword, t.operatorKeyword, t.modifier], color: "var(--md-code-keyword)" },
  { tag: [t.string, t.regexp, t.special(t.string)], color: "var(--md-code-string)" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "var(--md-code-number)" },
  { tag: t.comment, color: "var(--md-code-comment)" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "var(--md-code-name)" },
  { tag: [t.typeName, t.className, t.tagName], color: "var(--md-code-type)" },
  { tag: t.inserted, color: "var(--md-tip)" },
  { tag: t.deleted, color: "var(--md-caution)" },
  { tag: [t.propertyName, t.attributeName], color: "var(--md-code-property)" },
]);

const support = (more: readonly MarkdownConfig[]) => [
  markdown({
    base: markdownLanguage,
    codeLanguages: languages,
    extensions: [frontMatter, math, highlighted, footnotes, plainEmoji, ...more],
  }),
  syntaxHighlighting(highlight),
];
export const markdownSupport = support([]);
export const mdxSupport = support([mdx]);
