import type { Extension } from "@codemirror/state";
import { BlockType, type EditorView, GutterMarker, gutter } from "@codemirror/view";
import { RenderedBlock } from "./preview/blocks";
import { inlinePreview } from "./preview/inline";
import { PropertiesWidget } from "./preview/properties";

/** Line styles that move or resize the text, which its number has to follow. */
const shapes = /^md-(?:h\d|heading|blank|fence|mdx|front-matter|definition)/;

class LineNumber extends GutterMarker {
  constructor(
    readonly number: number,
    override readonly elementClass: string,
  ) {
    super();
  }
  override eq(other: LineNumber): boolean {
    return other.number === this.number && other.elementClass === this.elementClass;
  }
  override toDOM(): HTMLElement {
    // The outer part keeps the size of the line's text, to find its middle.
    const element = document.createElement("span");
    const digits = document.createElement("span");
    digits.textContent = String(this.number);
    element.append(digits);
    return element;
  }
}

function shapeOf(view: EditorView, from: number): string[] {
  const classes: string[] = [];
  view.plugin(inlinePreview)?.decorations.between(from, from, (start, _, { spec }) => {
    if (start !== from || typeof spec.class !== "string") return;
    classes.push(...spec.class.split(" ").filter((name: string) => shapes.test(name)));
  });
  return classes;
}

function numberAt(view: EditorView, from: number, to: number, extra: string[]): LineNumber {
  const { number } = view.state.doc.lineAt(from);
  const { head, from: start, to: end, empty } = view.state.selection.main;
  const classes = ["md-number", ...extra];
  if (head >= from && head <= to) classes.push("md-number-active");
  else if (!empty && from < end && to >= start) classes.push("md-number-selected");
  if (number === 1) classes.push("md-number-first");
  return new LineNumber(number, classes.join(" "));
}

/** Numbers beside the text, each level with the middle of the line it counts. */
export const lineNumbers: Extension = gutter({
  class: "md-numbers",
  lineMarker: (view, line) => numberAt(view, line.from, line.to, shapeOf(view, line.from)),
  // A rendered block counts from its first line; what is drawn below its source has no number.
  widgetMarker: (view, widget, block) =>
    block.length > 0
      ? numberAt(view, block.from, block.from + block.length, [
          `md-number-${widget instanceof RenderedBlock ? widget.kind : widget instanceof PropertiesWidget ? "properties" : "table"}`,
        ])
      : null,
  lineMarkerChange: () => true,
  domEventHandlers: {
    mousedown(view, line, event) {
      if (line.type !== BlockType.Text || (event as MouseEvent).button !== 0) return false;
      view.dispatch({
        selection: { anchor: line.from, head: line.to },
        userEvent: "select.pointer",
      });
      view.focus();
      return true;
    },
  },
});
