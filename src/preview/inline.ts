import { syntaxTree } from "@codemirror/language";
import { countColumn, type EditorState, type Range, type Text } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  type EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { emoji } from "../emoji";
import { decodeEntity, renderFragment } from "../html";
import { matchMath, renderMath } from "../math";
import { alerts, alertTitle } from "./alerts";
import { blockField } from "./blocks";
import { attention, type PreviewOptions, previewOptions, reveals } from "./state";

const hidden = Decoration.replace({});
const symbol = Decoration.mark({ class: "md-symbol" });
const lineClass = new Map<string, Decoration>();
function line(name: string): Decoration {
  let decoration = lineClass.get(name);
  if (!decoration) {
    decoration = Decoration.line({ class: name });
    lineClass.set(name, decoration);
  }
  return decoration;
}

const textStyles: Record<string, Decoration> = {
  StrongEmphasis: Decoration.mark({ class: "md-strong" }),
  Emphasis: Decoration.mark({ class: "md-emphasis" }),
  Strikethrough: Decoration.mark({ class: "md-strike" }),
  InlineCode: Decoration.mark({ class: "md-code" }),
  Highlight: Decoration.mark({ class: "md-tag-mark" }),
  Subscript: Decoration.mark({ class: "md-tag-sub", tagName: "sub" }),
  Superscript: Decoration.mark({ class: "md-tag-sup", tagName: "sup" }),
};
const linkText = Decoration.mark({ class: "md-link" });
const inlineTags: Record<string, Decoration> = Object.fromEntries(
  [
    "kbd",
    "sub",
    "sup",
    "u",
    "ins",
    "mark",
    "strong",
    "b",
    "em",
    "i",
    "s",
    "del",
    "code",
    "small",
    "a",
  ].map((tag) => [
    tag,
    Decoration.mark({ tagName: tag === "a" ? "span" : tag, class: `md-tag-${tag}` }),
  ]),
);

class TextWidget extends WidgetType {
  constructor(
    readonly text: string,
    readonly className: string,
  ) {
    super();
  }
  override eq(other: TextWidget): boolean {
    return other.text === this.text && other.className === this.className;
  }
  override toDOM(): HTMLElement {
    const element = document.createElement("span");
    element.className = this.className;
    element.textContent = this.text;
    return element;
  }
  override ignoreEvent(): boolean {
    return false;
  }
}

class AlertTitle extends WidgetType {
  constructor(readonly kind: string) {
    super();
  }
  override eq(other: AlertTitle): boolean {
    return other.kind === this.kind;
  }
  override toDOM(): HTMLElement {
    return alertTitle(this.kind);
  }
  override ignoreEvent(): boolean {
    return false;
  }
}

/** The first line of a code block: its language, and a button that copies the code. */
class CodeHeader extends WidgetType {
  constructor(readonly language: string) {
    super();
  }
  override eq(other: CodeHeader): boolean {
    return other.language === this.language;
  }
  override toDOM(view: EditorView): HTMLElement {
    const element = document.createElement("span");
    element.className = "md-fence-label";
    element.textContent = this.language;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "md-fence-copy";
    button.textContent = "Copy";
    button.tabIndex = -1;
    button.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    button.addEventListener("click", () => {
      const { state } = view;
      let node: SyntaxNode | null = syntaxTree(state).resolveInner(view.posAtDOM(element), 1);
      while (node && node.name !== "FencedCode") node = node.parent;
      const code = node?.getChildren("CodeText") ?? [];
      const text = code.map(({ from, to }) => state.sliceDoc(from, to)).join("");
      const say = (word: string) => {
        button.textContent = word;
        setTimeout(() => {
          button.textContent = "Copy";
        }, 1200);
      };
      navigator.clipboard.writeText(text).then(
        () => say("Copied"),
        () => say("Not copied"),
      );
    });
    element.append(button);
    return element;
  }
  override ignoreEvent(event: Event): boolean {
    return event.target instanceof HTMLButtonElement;
  }
}

class Checkbox extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }
  override eq(other: Checkbox): boolean {
    return other.checked === this.checked;
  }
  override toDOM(view: EditorView): HTMLElement {
    // As wide as other markers, so the cursor after it is already where the text will start.
    const marker = document.createElement("span");
    marker.className = "md-task-marker";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "md-checkbox";
    box.checked = this.checked;
    box.setAttribute("aria-label", "Done");
    box.addEventListener("mousedown", (event) => event.preventDefault());
    box.addEventListener("click", (event) => {
      event.preventDefault();
      const from = view.posAtDOM(marker);
      view.dispatch({
        changes: { from: from + 1, to: from + 2, insert: this.checked ? " " : "x" },
        userEvent: "input.toggle",
      });
    });
    marker.append(box);
    return marker;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

/** An image, or any inline HTML that stands on its own. */
class RenderedInline extends WidgetType {
  constructor(
    readonly source: string,
    readonly options: PreviewOptions,
  ) {
    super();
  }
  override eq(other: RenderedInline): boolean {
    return other.source === this.source && other.options === this.options;
  }
  override toDOM(view: EditorView): HTMLElement {
    const element = document.createElement("span");
    element.className = "md-inline";
    const fragment = renderFragment(this.source, this.options);
    element.append(...(fragment.querySelector("p")?.childNodes ?? fragment.childNodes));
    for (const image of element.querySelectorAll("img")) {
      image.addEventListener("load", () => view.requestMeasure());
      image.addEventListener("error", () => {
        image.replaceWith(missing(image.alt));
        view.requestMeasure();
      });
      if (!image.hasAttribute("src")) image.replaceWith(missing(image.alt));
    }
    return element;
  }
  override ignoreEvent(): boolean {
    return false;
  }
}

class Formula extends WidgetType {
  readonly source: string;

  constructor(source: string) {
    super();
    this.source = source;
  }
  override eq(other: Formula): boolean {
    return other.source === this.source;
  }
  override toDOM(view: EditorView): HTMLElement {
    const element = document.createElement("span");
    element.className = "md-math";
    const math = matchMath(this.source);
    if (math) renderMath(element, math.tex, math.display, () => view.requestMeasure());
    return element;
  }
  override ignoreEvent(): boolean {
    return false;
  }
}

function missing(alt: string): HTMLElement {
  const element = document.createElement("span");
  element.className = "md-missing";
  element.textContent = alt ? `Image not found: ${alt}` : "Image not found";
  return element;
}

const mdxText = Decoration.mark({ class: "md-code", attributes: { spellcheck: "false" } });

export function decorateInline(
  state: EditorState,
  ranges: readonly { from: number; to: number }[],
): DecorationSet {
  const out: Range<Decoration>[] = [];
  const options = state.facet(previewOptions);
  const rendered = state.field(blockField, false)?.blocks ?? [];
  const { doc } = state;
  const isShown = (from: number, to: number) => {
    if (options.showSymbols === "cursor") return reveals(state, from, to);
    return reveals(state, doc.lineAt(from).from, doc.lineAt(to).to);
  };
  const eachLine = (from: number, to: number, visit: (start: number, index: number) => void) => {
    const first = doc.lineAt(from).number;
    const last = doc.lineAt(to).number;
    for (let number = first; number <= last; number++) visit(doc.line(number).from, number - first);
  };
  const mark = (from: number, to: number, shown: boolean) => {
    if (from < to) out.push((shown ? symbol : hidden).range(from, to));
  };

  for (const { from, to } of ranges) {
    if (doc.length > 0) {
      eachLine(from, to, (start) => {
        if (isGap(doc, doc.lineAt(start).number) && !keepsBlankLines(state, start)) {
          out.push(line("md-blank").range(start));
        }
      });
    }
    const openTags: { name: string; from: number; to: number }[] = [];
    syntaxTree(state).iterate({
      from,
      to,
      enter: (ref) => {
        const { name } = ref;
        if (
          name !== "Document" &&
          name !== "FrontMatter" &&
          rendered.some((block) => block.from <= ref.from && block.to >= ref.to)
        ) {
          eachLine(Math.max(ref.from, from), Math.min(ref.to, to), (start) =>
            out.push(line("md-source-line").range(start)),
          );
          return false;
        }
        const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(name);
        if (heading) {
          eachLine(ref.from, ref.to, (start) =>
            out.push(line(`md-heading md-h${heading[1]}`).range(start)),
          );
          return true;
        }
        const style = textStyles[name];
        if (style) {
          out.push(style.range(ref.from, ref.to));
          return true;
        }
        switch (name) {
          case "HeaderMark": {
            const owner = ref.node.parent ?? ref.node;
            const shown = isShown(doc.lineAt(owner.from).from, doc.lineAt(owner.to).to);
            const start = ref.from;
            let end = ref.to;
            if (start === owner.from && doc.sliceString(end, end + 1) === " ") end++;
            mark(start, end, shown);
            break;
          }
          case "EmphasisMark":
          case "StrikethroughMark":
          case "HighlightMark":
          case "SubscriptMark":
          case "SuperscriptMark":
          case "CodeMark": {
            const owner = ref.node.parent ?? ref.node;
            if (owner.name === "FencedCode") break;
            mark(ref.from, ref.to, isShown(owner.from, owner.to));
            break;
          }
          case "Escape":
            mark(ref.from, ref.from + 1, isShown(ref.from, ref.to));
            break;
          case "Entity":
            if (!isShown(ref.from, ref.to)) {
              const text = decodeEntity(doc.sliceString(ref.from, ref.to));
              out.push(
                Decoration.replace({ widget: new TextWidget(text, "md-entity") }).range(
                  ref.from,
                  ref.to,
                ),
              );
            }
            break;
          case "Link": {
            const marks = ref.node.getChildren("LinkMark");
            const open = marks[0];
            const close = marks[1];
            if (!open || !close) break;
            const shown = isShown(ref.from, ref.to);
            if (open.to < close.from) out.push(linkText.range(open.to, close.from));
            mark(open.from, open.to, shown);
            if (doc.lineAt(close.from).number === doc.lineAt(ref.to).number) {
              mark(close.from, ref.to, shown);
            }
            return true;
          }
          case "Autolink":
            for (const bracket of ref.node.getChildren("LinkMark")) {
              mark(bracket.from, bracket.to, isShown(ref.from, ref.to));
            }
            return true;
          case "LinkReference":
            eachLine(ref.from, ref.to, (start) => out.push(line("md-definition").range(start)));
            return true;
          case "FootnoteReference":
          case "FootnoteLabel": {
            const isLabel = name === "FootnoteLabel";
            if (isLabel) out.push(line("md-definition").range(doc.lineAt(ref.from).from));
            if (isShown(ref.from, ref.to)) {
              out.push(symbol.range(ref.from, ref.to));
            } else {
              const id = doc.sliceString(ref.from + 2, ref.to).replace(/\].*$/, "");
              const widget = new TextWidget(id, isLabel ? "md-footnote-label" : "md-footnote");
              out.push(Decoration.replace({ widget }).range(ref.from, ref.to));
            }
            return false;
          }
          case "Emoji": {
            const picture = emoji(doc.sliceString(ref.from + 1, ref.to - 1));
            if (picture && !isShown(ref.from, ref.to)) {
              const widget = new TextWidget(picture, "md-emoji");
              out.push(Decoration.replace({ widget }).range(ref.from, ref.to));
            }
            break;
          }
          case "LinkMark":
          case "LinkLabel":
          case "LinkTitle":
            break;
          case "URL":
            if (ref.node.parent?.name !== "Link" && ref.node.parent?.name !== "Image") {
              out.push(linkText.range(ref.from, ref.to));
            }
            break;
          case "Image": {
            if (doc.lineAt(ref.from).number !== doc.lineAt(ref.to).number) return false;
            const widget = new RenderedInline(doc.sliceString(ref.from, ref.to), options);
            if (isShown(ref.from, ref.to)) {
              out.push(symbol.range(ref.from, ref.to));
              out.push(Decoration.widget({ widget, side: 1 }).range(ref.to));
            } else out.push(Decoration.replace({ widget }).range(ref.from, ref.to));
            return false;
          }
          case "InlineMath": {
            if (isShown(ref.from, ref.to) || doc.lineAt(ref.from).to < ref.to) {
              out.push(symbol.range(ref.from, ref.to));
            } else {
              const widget = new Formula(doc.sliceString(ref.from, ref.to));
              out.push(Decoration.replace({ widget }).range(ref.from, ref.to));
            }
            return false;
          }
          case "HTMLTag": {
            const source = doc.sliceString(ref.from, ref.to);
            const tag = /^<(\/?)([a-zA-Z][\w-]*)/.exec(source);
            const tagName = tag?.[2]?.toLowerCase() ?? "";
            if (tagName === "img" || tagName === "br") {
              if (source.includes("\n") || isShown(ref.from, ref.to)) {
                out.push(symbol.range(ref.from, ref.to));
              } else {
                const widget = new RenderedInline(source, options);
                out.push(Decoration.replace({ widget }).range(ref.from, ref.to));
              }
            } else if (inlineTags[tagName] && tag?.[1] === "") {
              openTags.push({ name: tagName, from: ref.from, to: ref.to });
            } else if (tag?.[1] === "/") {
              const index = openTags.findLastIndex((candidate) => candidate.name === tagName);
              const start = openTags[index];
              const decoration = inlineTags[tagName];
              if (!start || !decoration) break;
              openTags.length = index;
              if (start.to < ref.from) out.push(decoration.range(start.to, ref.from));
              const shown = isShown(start.from, ref.to);
              mark(start.from, start.to, shown);
              mark(ref.from, ref.to, shown);
            }
            break;
          }
          case "Blockquote": {
            if (ref.node.parent?.name === "Blockquote") break;
            const first = doc.lineAt(ref.from);
            const kind = /^\s*>\s*\[!(\w+)\]\s*$/.exec(first.text)?.[1]?.toUpperCase() ?? "";
            const title = alerts[kind];
            const name = title ? `md-quote md-alert md-alert-${kind.toLowerCase()}` : "md-quote";
            const lastLine = doc.lineAt(ref.to).from;
            const lists = listDepth(ref.node);
            eachLine(ref.from, ref.to, (start, index) => {
              const marks = /^[\s>]*/.exec(doc.lineAt(start).text)?.[0].match(/>/g)?.length ?? 0;
              const style = `--md-quotes: ${Math.max(1, marks)}; --md-quote-lists: ${lists}`;
              out.push(Decoration.line({ class: name, attributes: { style } }).range(start));
              if (index === 0) out.push(line("md-quote-first").range(start));
              if (start === lastLine) out.push(line("md-quote-last").range(start));
            });
            if (title && !isShown(first.from, first.to)) {
              const at = first.from + first.text.indexOf("[!");
              out.push(Decoration.replace({ widget: new AlertTitle(kind) }).range(at, first.to));
            }
            break;
          }
          case "QuoteMark": {
            const own = doc.lineAt(ref.from);
            const end = doc.sliceString(ref.to, ref.to + 1) === " " ? ref.to + 1 : ref.to;
            mark(ref.from, end, isShown(own.from, own.to));
            break;
          }
          case "MdxInline":
            out.push(mdxText.range(ref.from, ref.to));
            return false;
          case "MdxCode": {
            const last = doc.lineAt(ref.to).from;
            eachLine(ref.from, ref.to, (start, index) => {
              const edge =
                (index === 0 ? " md-fence-first" : "") + (start === last ? " md-fence-last" : "");
              out.push(line(`md-fence md-mdx${edge}`).range(start));
            });
            return false;
          }
          case "ListItem":
            decorateListItem(ref.node, state, out);
            break;
          case "FencedCode":
          case "CodeBlock": {
            const shown = isShown(ref.from, ref.to);
            const fenced = name === "FencedCode";
            const lastLine = doc.lineAt(ref.to).from;
            const closed = fenced && ref.node.getChildren("CodeMark").length > 1;
            const plain = fenced ? "" : " md-fence-indented";
            let columns = 0;
            eachLine(ref.from, ref.to, (start) => {
              columns = Math.max(columns, countColumn(doc.lineAt(start).text, state.tabSize));
            });
            // Most code fits the page, and needs nothing said about its width.
            const style = columns > 70 ? { attributes: { style: `--md-columns: ${columns}` } } : {};
            eachLine(ref.from, ref.to, (start, index) => {
              const edge =
                (index === 0 ? " md-fence-first" : "") +
                (start === lastLine ? " md-fence-last" : "");
              const isFence = fenced && (index === 0 || (closed && start === lastLine));
              const fenceMark = ` md-fence-mark${shown ? "" : " md-fence-closed"}`;
              const name = `md-fence${plain}${edge}${isFence ? fenceMark : ""}`;
              out.push(Decoration.line({ class: name, ...style }).range(start));
              const end = doc.lineAt(start).to;
              if (!fenced && !shown) {
                // The spaces that make it code are not part of it.
                const indent = /^(?: {4}|\t)/.exec(doc.sliceString(start, end))?.[0].length ?? 0;
                if (indent > 0) out.push(hidden.range(start, start + indent));
              }
              if (isFence && start < end) {
                if (shown) out.push(symbol.range(start, end));
                else {
                  const info = index === 0 ? ref.node.getChild("CodeInfo") : null;
                  const label = info ? doc.sliceString(info.from, info.to).split(/[\s{]/)[0] : "";
                  out.push(
                    Decoration.replace(
                      index === 0 ? { widget: new CodeHeader(label ?? "") } : {},
                    ).range(start, end),
                  );
                }
              }
            });
            return fenced;
          }
          case "FrontMatter": {
            const shown = isShown(ref.from, ref.to);
            const lastLine = doc.lineAt(ref.to).from;
            eachLine(ref.from, ref.to, (start, index) => {
              const isEdge = index === 0 || start === lastLine;
              const edge =
                (index === 0 ? " md-fence-first" : "") +
                (start === lastLine ? " md-fence-last" : "") +
                (isEdge ? ` md-fence-mark${shown ? "" : " md-fence-closed"}` : "");
              out.push(line(`md-fence md-front-matter${edge}`).range(start));
              if (isEdge) mark(start, doc.lineAt(start).to, shown);
            });
            return false;
          }
          case "CommentBlock":
          case "Comment":
            out.push(symbol.range(ref.from, ref.to));
            return false;
        }
        return true;
      },
    });
  }
  return Decoration.set(out, true);
}

const isBlank = (text: string) => /^[\s>]*$/.test(text);

/**
 * The blank line after a paragraph sets it apart from the next one. The others, and the last line
 * of the document, are where someone is about to write: as high as they will be with text in them.
 */
function isGap(doc: Text, number: number): boolean {
  if (!isBlank(doc.line(number).text) || number === 1 || number === doc.lines) return false;
  return !isBlank(doc.line(number - 1).text);
}

/** Blank lines are part of code, but only a gap between paragraphs elsewhere. */
function keepsBlankLines(state: EditorState, position: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(position, 1);
  for (; node; node = node.parent) {
    if (/^(FencedCode|CodeBlock|MdxCode|FrontMatter|HTMLBlock|BlockMath)$/.test(node.name))
      return true;
  }
  return false;
}

function listDepth(within: SyntaxNode): number {
  let depth = 0;
  for (let node: SyntaxNode | null = within; node; node = node.parent) {
    if (node.name === "ListItem") depth++;
  }
  return depth;
}

function decorateListItem(item: SyntaxNode, state: EditorState, out: Range<Decoration>[]): void {
  const { doc } = state;
  const depth = listDepth(item);
  const marker = item.getChild("ListMark");
  if (!marker) return;
  const first = doc.lineAt(item.from);
  const contentStart =
    marker.to + (/^\s*/.exec(doc.sliceString(marker.to, first.to))?.[0].length ?? 0);
  const task = item.getChild("Task")?.getChild("TaskMarker");
  const checked = task ? /x/i.test(doc.sliceString(task.from, task.to)) : false;
  const style = `--md-depth: ${depth}`;
  out.push(
    Decoration.line({
      class: `md-item${task ? " md-task" : ""}${checked ? " md-done" : ""}`,
      attributes: { style },
    }).range(first.from),
  );
  // Indentation is drawn by the line style, so nested items line up whatever the file uses.
  const before = doc.sliceString(first.from, marker.from);
  // In a quote, the space after each > is hidden with it.
  const indent = /^\s*(?:>\s?)*(\s*)$/.exec(before)?.[1]?.length ?? 0;
  const start = before.includes(">") ? marker.from - indent : first.from;
  if (start < marker.from && before.trim().replace(/[>\s]/g, "") === "") {
    out.push(hidden.range(start, marker.from));
  }
  const ordered = item.parent?.name === "OrderedList";
  // Written out while the cursor is in it, or while it may still become something else. Where the
  // text starts is not in it: the cursor there has to stand where the first letter will.
  const shown = contentStart === marker.to || reveals(state, marker.from, contentStart - 1);
  if (task && !reveals(state, marker.from, task.to)) {
    out.push(hidden.range(marker.from, task.from));
    // With the space after it, so the text starts where wrapped lines do.
    const end = doc.sliceString(task.to, task.to + 1) === " " ? task.to + 1 : task.to;
    out.push(Decoration.replace({ widget: new Checkbox(checked) }).range(task.from, end));
  } else if (shown || task) {
    out.push(
      Decoration.mark({ class: `md-marker${shown ? " md-symbol" : ""}` }).range(
        marker.from,
        Math.max(contentStart, marker.to),
      ),
    );
  } else {
    out.push(
      Decoration.replace({
        widget: ordered
          ? new TextWidget(doc.sliceString(marker.from, marker.to), "md-marker")
          : new TextWidget("", `md-marker md-bullet md-bullet-${Math.min(depth, 3)}`),
      }).range(marker.from, contentStart),
    );
  }
  const nested = item.getChild("BulletList") ?? item.getChild("OrderedList");
  const end = nested ? nested.from - 1 : item.to;
  for (
    let number = first.number + 1;
    number <= doc.lineAt(Math.max(end, item.from)).number;
    number++
  ) {
    const next = doc.line(number);
    if (nested && next.from >= doc.lineAt(nested.from).from) break;
    out.push(Decoration.line({ class: "md-item-more", attributes: { style } }).range(next.from));
    const space = /^\s*/.exec(next.text)?.[0].length ?? 0;
    if (space > 0) out.push(hidden.range(next.from, next.from + space));
  }
}

export const inlinePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = decorateInline(view.state, view.visibleRanges);
    }
    update(update: ViewUpdate): void {
      const { state, startState } = update;
      if (state.field(attention).pointerDown && !update.docChanged && !update.viewportChanged)
        return;
      if (
        update.docChanged ||
        update.viewportChanged ||
        update.selectionSet ||
        syntaxTree(state) !== syntaxTree(startState) ||
        state.field(attention) !== startState.field(attention) ||
        state.facet(previewOptions) !== startState.facet(previewOptions)
      ) {
        this.decorations = decorateInline(state, update.view.visibleRanges);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);
