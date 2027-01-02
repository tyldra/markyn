import { type EditorState, Facet, StateEffect, StateField } from "@codemirror/state";
import type { RenderContext } from "../html";

export interface PreviewOptions extends RenderContext {
  readonly showSymbols: "cursor" | "line";
  /** Changes with the theme, whose colors diagrams are drawn in. */
  readonly look: number;
}

export const previewOptions = Facet.define<PreviewOptions, PreviewOptions>({
  combine: (values) =>
    values[0] ?? {
      dir: null,
      remoteImages: true,
      mediaBase: "",
      mdx: false,
      showSymbols: "cursor",
      look: 0,
    },
});

/** Holds the layout still while the mouse is down, so text does not move under the pointer. */
export const setPointerDown = StateEffect.define<boolean>();

interface Attention {
  /** False until the user first clicks or types, so a file opens fully formatted. */
  readonly touched: boolean;
  readonly pointerDown: boolean;
}

export const attention = StateField.define<Attention>({
  create: () => ({ touched: false, pointerDown: false }),
  update(value, tr) {
    let { touched, pointerDown } = value;
    for (const effect of tr.effects) if (effect.is(setPointerDown)) pointerDown = effect.value;
    if (tr.isUserEvent("select") || tr.isUserEvent("input") || tr.isUserEvent("delete")) {
      touched = true;
    }
    return touched === value.touched && pointerDown === value.pointerDown
      ? value
      : { touched, pointerDown };
  },
});

/** Whether the cursor or selection reaches a range, so its Markdown should show. */
export function reveals(state: EditorState, from: number, to: number): boolean {
  if (!state.field(attention).touched) return false;
  return state.selection.ranges.some(
    (range) =>
      range.from <= to &&
      range.to >= from &&
      // A selection right across keeps the page still; only one that starts or ends here opens it.
      !(range.from < from && range.to > to),
  );
}
