import { syntaxTree } from "@codemirror/language";
import { type EditorState, type Extension, Prec, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, keymap, WidgetType } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { renderDiagram } from "../diagram";
import { headingsIn } from "../headings";
import { leavesElementOpen, renderFragment } from "../html";
import { renderMath } from "../math";
import { parseProperties, propertiesEnd } from "../properties";
import { focusProperties, PropertiesWidget } from "./properties";
import { attention, type PreviewOptions, previewOptions, reveals } from "./state";
import { focusTable, TableWidget } from "./table";

/** A part of the document shown as one rendered piece until the cursor enters it. */
export interface Block {
  readonly from: number;
  readonly to: number;
  readonly kind: "html" | "table" | "rule" | "math" | "diagram" | "toc" | "properties";
  /** How many lists it lies in, which it is indented by. */
  readonly depth: number;
}

/** HTML blocks after the first that one unclosed element may take in. */
const groupLimit = 200;

export function findBlocks(state: EditorState): Block[] {
  const blocks: Block[] = [];
  collect(state, syntaxTree(state).topNode, 0, blocks);
  return blocks;
}

function collect(state: EditorState, parent: SyntaxNode, depth: number, blocks: Block[]): void {
  for (let node = parent.firstChild; node; node = node.nextSibling) {
    if (/^(BulletList|OrderedList)$/.test(node.name)) {
      collect(state, node, depth, blocks);
      continue;
    }
    if (node.name === "ListItem") {
      collect(state, node, depth + 1, blocks);
      continue;
    }
    const properties = propertiesAt(state, node);
    if (properties !== null) {
      blocks.push({ from: node.from, to: properties, kind: "properties", depth });
      while (node.nextSibling && node.nextSibling.from < properties) node = node.nextSibling;
      continue;
    }
    const kind = kindOf(state, node);
    if (!kind) continue;
    // Beside a list marker there is no line of its own to draw it on.
    const line = state.doc.lineAt(node.from);
    if (state.doc.sliceString(line.from, node.from).trim() !== "") continue;
    const { from } = node;
    if (kind === "html") node = endOfHTML(state, node);
    blocks.push({ from, to: node.to, kind, depth });
  }
}

/** Where the properties that start with a node end, if it starts any. */
export function propertiesAt(state: EditorState, node: SyntaxNode): number | null {
  let to = node.to;
  if (node.name === "HorizontalRule" && node.parent?.name === "Document") {
    const { doc } = state;
    const line = (number: number) =>
      number > 0 && number <= doc.lines ? doc.line(number).text : undefined;
    const end = propertiesEnd(line, doc.lineAt(node.from).number);
    if (end === null) return null;
    to = doc.line(end).to;
  } else if (node.name !== "FrontMatter") return null;
  return parseProperties(state.doc.sliceString(node.from, to)) ? to : null;
}

function kindOf(state: EditorState, node: SyntaxNode): Block["kind"] | null {
  switch (node.name) {
    case "Table":
      return "table";
    case "HorizontalRule":
      return "rule";
    case "BlockMath":
      return "math";
    case "HTMLBlock":
      return "html";
    case "FencedCode": {
      const info = node.getChild("CodeInfo");
      const name = info ? state.sliceDoc(info.from, info.to).trim() : "";
      return name === "mermaid" ? "diagram" : null;
    }
    case "Paragraph":
      return node.to - node.from < 12 && isContents(state.sliceDoc(node.from, node.to))
        ? "toc"
        : null;
    default:
      return null;
  }
}

/** `[TOC]` as Typora writes it, or `[[_TOC_]]` as GitLab does. */
export function isContents(text: string): boolean {
  return /^\[(?:toc|\[_toc_\])\]$/i.test(text.trim());
}

/**
 * A blank line ends an HTML block in Markdown even inside an open <table> or <details>, so take
 * in what follows until the element closes.
 */
function endOfHTML(state: EditorState, node: SyntaxNode): SyntaxNode {
  let last = node;
  for (let count = 0; leavesElementOpen(state.sliceDoc(node.from, last.to)); count++) {
    const next = last.nextSibling;
    if (!next || count === groupLimit) return node;
    last = next;
  }
  return last;
}

/** The list of headings that stands in for `[TOC]`. */
export function contents(
  headings: readonly { readonly level: number; readonly text: string }[],
): HTMLElement {
  const nav = document.createElement("nav");
  nav.className = "md-toc";
  const top = Math.min(6, ...headings.map(({ level }) => level));
  for (const { level, text } of headings) {
    const link = document.createElement("a");
    link.textContent = text;
    link.style.setProperty("--level", String(level - top));
    nav.append(link);
  }
  if (headings.length === 0) nav.textContent = "Headings you write appear here.";
  return nav;
}

export class RenderedBlock extends WidgetType {
  constructor(
    readonly source: string,
    readonly kind: Block["kind"],
    readonly options: PreviewOptions,
    readonly depth: number,
  ) {
    super();
  }

  override eq(other: RenderedBlock): boolean {
    return (
      other.source === this.source &&
      other.kind === this.kind &&
      other.options === this.options &&
      other.depth === this.depth
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const element = document.createElement("div");
    element.className = `md-block md-block-${this.kind}`;
    element.style.setProperty("--md-depth", String(this.depth));
    // Images, diagrams and <details> change the height after the editor has measured it.
    const remeasure = () => view.requestMeasure();
    if (this.kind === "rule") element.append(document.createElement("hr"));
    else if (this.kind === "math") {
      renderMath(element, this.source.replace(/^\s*\$\$|\$\$\s*$/g, ""), true, remeasure);
    } else if (this.kind === "diagram") {
      const code = this.source.replace(/^.*\n?/, "").replace(/\n?\s*[`~]{3,}\s*$/, "");
      renderDiagram(element, code, this.options.look, remeasure);
    } else if (this.kind === "toc") {
      const list = contents(JSON.parse(this.source));
      list.addEventListener("click", (event) => {
        const index = [...list.children].indexOf(event.target as Element);
        const heading = headingsIn(view.state)[index];
        if (!heading) return;
        view.dispatch({
          selection: { anchor: heading.from },
          effects: EditorView.scrollIntoView(heading.from, { y: "start", yMargin: 24 }),
        });
      });
      element.append(list);
    } else element.append(renderFragment(this.source, this.options));
    element.addEventListener("load", remeasure, true);
    element.addEventListener("error", remeasure, true);
    element.addEventListener("toggle", remeasure, true);
    element.addEventListener("mousedown", (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey) return;
      if (
        event.target instanceof Element &&
        event.target.closest("summary, video, audio, .md-toc a")
      )
        return;
      event.preventDefault();
      view.dispatch({ selection: { anchor: view.posAtDOM(element) }, userEvent: "select.pointer" });
      view.focus();
    });
    return element;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

interface BlockState {
  readonly blocks: readonly Block[];
  readonly decorations: DecorationSet;
}

/** What the block is drawn from; the same source needs no new drawing. */
function sourceOf(state: EditorState, block: Block): string {
  if (block.kind === "toc") {
    return JSON.stringify(headingsIn(state).map(({ level, text }) => ({ level, text })));
  }
  return state.doc.sliceString(block.from, block.to);
}

function decorate(state: EditorState, blocks: readonly Block[]): DecorationSet {
  const options = state.facet(previewOptions);
  return Decoration.set(
    blocks.flatMap((block) => {
      const start = state.doc.lineAt(block.from).from;
      const widget =
        block.kind === "table"
          ? new TableWidget(state.doc.sliceString(start, block.to), options, block.depth)
          : block.kind === "properties"
            ? new PropertiesWidget(state.doc.sliceString(start, block.to))
            : new RenderedBlock(sourceOf(state, block), block.kind, options, block.depth);
      if (!reveals(state, block.from, block.to)) {
        return [Decoration.replace({ widget, block: true }).range(start, block.to)];
      }
      // Formulas and diagrams stay in view below their source while it is edited.
      return block.kind === "math" || block.kind === "diagram"
        ? [Decoration.widget({ widget, block: true, side: 1 }).range(block.to)]
        : [];
    }),
  );
}

export const blockField = StateField.define<BlockState>({
  create(state) {
    const blocks = findBlocks(state);
    return { blocks, decorations: decorate(state, blocks) };
  },
  update(value, tr) {
    const { state, startState } = tr;
    const reparsed = tr.docChanged || syntaxTree(state) !== syntaxTree(startState);
    if (state.field(attention).pointerDown && !tr.docChanged) return value;
    const blocks = reparsed ? findBlocks(state) : value.blocks;
    if (
      !reparsed &&
      !tr.selection &&
      state.field(attention) === startState.field(attention) &&
      state.facet(previewOptions) === startState.facet(previewOptions)
    ) {
      return value;
    }
    return { blocks, decorations: decorate(state, blocks) };
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

/** Moves the cursor into a rendered block instead of over it. */
function enterBlock(view: EditorView, forward: boolean, sideways = false): boolean {
  const range = view.state.selection.main;
  if (!range.empty) return false;
  const { doc } = view.state;
  const line = doc.lineAt(range.head);
  const number = line.number + (forward ? 1 : -1);
  if (number < 1 || number > doc.lines) return false;
  const next = doc.line(number);
  const block = view.state
    .field(blockField)
    .blocks.find((candidate) => candidate.from <= next.to && candidate.to >= next.from);
  if (!block || (block.from <= range.head && block.to >= range.head)) return false;
  if (sideways) {
    if (range.head !== (forward ? line.to : line.from)) return false;
  } else {
    // Wrapped paragraphs: only the last (or first) visual row leaves the line.
    const moved = view.moveVertically(range, forward);
    if (moved.head >= line.from && moved.head <= line.to && moved.head !== range.head) return false;
  }
  if (block.kind === "properties" && focusProperties(view, doc.lineAt(block.from).from, !forward)) {
    return true;
  }
  if (block.kind === "table" && focusTable(view, doc.lineAt(block.from).from, !forward))
    return true;
  view.dispatch({
    selection: { anchor: forward ? block.from : block.to },
    scrollIntoView: true,
    userEvent: "select",
  });
  return true;
}

export const blockPreview: Extension = [
  blockField,
  Prec.high(
    keymap.of([
      { key: "ArrowDown", run: (view) => enterBlock(view, true) },
      { key: "ArrowUp", run: (view) => enterBlock(view, false) },
      { key: "ArrowRight", run: (view) => enterBlock(view, true, true) },
      { key: "ArrowLeft", run: (view) => enterBlock(view, false, true) },
    ]),
  ),
];
