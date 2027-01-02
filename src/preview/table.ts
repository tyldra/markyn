import { isolateHistory } from "@codemirror/commands";
import { type EditorView, WidgetType } from "@codemirror/view";
import { renderFragment } from "../html";
import { iconMarkup, iconName } from "../icons";
import { isComposing } from "../keys";
import type { PreviewOptions } from "./state";
import {
  type Align,
  type Change,
  cellText,
  deleteColumn,
  deleteRow,
  insertColumn,
  insertRow,
  parseTable,
  setAlign,
  setCell,
  type Table,
} from "./tableModel";

interface Position {
  readonly row: number;
  readonly column: number;
}

type Caret = "start" | "end" | "all";

const views = new WeakMap<HTMLElement, TableView>();
let current: TableView | null = null;

/** The table whose cell has the keyboard, if any. */
export function activeTable(): TableView | null {
  return current;
}

/** Puts the cursor in a cell of the table that starts at a position. */
export function focusTable(view: EditorView, from: number, last = false): boolean {
  for (const element of view.contentDOM.querySelectorAll<HTMLElement>(".md-block-table")) {
    const table = views.get(element);
    if (!table || view.posAtDOM(element) !== from) continue;
    table.enter(last);
    return true;
  }
  return false;
}

/** Where in the document the letter under the mouse is, in the cell that is shown as typed. */
export function positionInTable(view: EditorView, event: MouseEvent): number | null {
  const range = document.caretRangeFromPoint(event.clientX, event.clientY);
  const offset = range && current?.sourceAt(range);
  return current && typeof offset === "number" ? view.posAtDOM(current.dom) + offset : null;
}

export class TableWidget extends WidgetType {
  readonly source: string;
  readonly options: PreviewOptions;
  readonly depth: number;

  constructor(source: string, options: PreviewOptions, depth: number) {
    super();
    this.source = source;
    this.options = options;
    this.depth = depth;
  }

  override eq(other: TableWidget): boolean {
    return (
      other.source === this.source && other.options === this.options && other.depth === this.depth
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const table = new TableView(view, this.source, this.options);
    views.set(table.dom, table);
    table.dom.style.setProperty("--md-depth", String(this.depth));
    return table.dom;
  }

  /** Keeps the cell being typed in, instead of drawing the table again. */
  override updateDOM(dom: HTMLElement): boolean {
    const table = views.get(dom);
    if (!table) return false;
    dom.style.setProperty("--md-depth", String(this.depth));
    table.update(this.source, this.options);
    return true;
  }

  override destroy(dom: HTMLElement): void {
    if (current === views.get(dom)) current = null;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

const tools: readonly (readonly [id: string, title: string, icon: string] | null)[] = [
  ["table.alignLeft", "Align left", "M2.5 4h11M2.5 8h6M2.5 12h9"],
  ["table.alignCenter", "Align center", "M2.5 4h11M5 8h6M3.5 12h9"],
  ["table.alignRight", "Align right", "M2.5 4h11M7.5 8h6M4.5 12h9"],
  null,
  ["table.rowBelow", "Add row below", "M2.5 3h11v4h-11zM8 9.5v4M6 11.5h4"],
  ["table.columnRight", "Add column to the right", "M3 2.5h4v11H3zM9.5 8h4M11.5 6v4"],
  null,
  ["table.deleteRow", "Delete row", "M2.5 3h11v4h-11zM6 11.5h4"],
  ["table.deleteColumn", "Delete column", "M3 2.5h4v11H3zM9.5 8h4"],
];

/** A table drawn as a table, whose cells are edited where they stand. */
export class TableView {
  readonly dom = document.createElement("div");
  readonly #view: EditorView;
  readonly #element = document.createElement("table");
  readonly #bar = document.createElement("div");
  #table: Table | null;
  #options: PreviewOptions;
  #active: Position | null = null;
  #composing = false;
  /** The mouse pressed a cell: keep its formatted text until the click has placed the cursor. */
  #pressed = false;

  constructor(view: EditorView, source: string, options: PreviewOptions) {
    this.#view = view;
    this.#options = options;
    this.#table = parseTable(source);
    this.dom.className = "md-block md-block-table";
    const scroll = document.createElement("div");
    scroll.className = "md-table-scroll";
    scroll.append(this.#element);
    this.#bar.className = "md-table-bar";
    this.#bar.setAttribute("role", "toolbar");
    this.#bar.setAttribute("aria-label", "Table");
    this.#bar.append(
      ...tools.map((tool) => (tool ? this.#button(...tool) : document.createElement("i"))),
    );
    const addRow = this.#button("table.addRow", "Add row", "M8 4v8M4 8h8");
    addRow.classList.add("md-table-add-row");
    const addColumn = this.#button("table.addColumn", "Add column", "M8 4v8M4 8h8");
    addColumn.classList.add("md-table-add-column");
    this.dom.append(scroll, addRow, addColumn, this.#bar);
    this.#build();
    this.#listen();
  }

  #button(id: string, title: string, shapes: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.tabIndex = -1;
    button.title = title;
    button.setAttribute("aria-label", title);
    button.dataset.command = id;
    button.innerHTML = iconMarkup(iconName(id), shapes);
    // Keeps the keyboard in the cell.
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => this.run(id));
    return button;
  }

  update(source: string, options: PreviewOptions): void {
    const before = this.#table;
    const redraw = options !== this.#options;
    this.#table = parseTable(source);
    this.#options = options;
    const table = this.#table;
    if (!table) return;
    if (
      before?.rows.length !== table.rows.length ||
      before.align.join() !== table.align.join() ||
      before.align.length !== table.align.length
    ) {
      this.#build();
      return;
    }
    table.rows.forEach((_, row) => {
      table.align.forEach((_, column) => {
        const text = cellText(table, row, column);
        if (this.#isActive(row, column)) {
          const cell = this.#cell(row, column);
          // Differs after an undo, not after typing.
          if (cell && !this.#composing && typed(cell).trim() !== text) {
            cell.textContent = text;
            placeCaret(cell, text.length);
            this.#keepInView();
          }
        } else if (redraw || cellText(before, row, column) !== text) this.#draw(row, column);
      });
    });
  }

  #build(): void {
    const table = this.#table;
    if (!table) return;
    // An undo can redraw the table around the cell being typed in.
    const active = this.#active;
    const head = document.createElement("thead");
    const body = document.createElement("tbody");
    table.rows.forEach((_, row) => {
      const line = document.createElement("tr");
      table.align.forEach((align, column) => {
        const cell = document.createElement(row === 0 ? "th" : "td");
        cell.contentEditable = "plaintext-only";
        cell.spellcheck = this.#view.contentDOM.spellcheck;
        cell.dataset.row = String(row);
        cell.dataset.column = String(column);
        if (align) cell.align = align;
        line.append(cell);
      });
      (row === 0 ? head : body).append(line);
    });
    this.#element.replaceChildren(head, body);
    table.rows.forEach((_, row) => {
      table.align.forEach((_, column) => {
        this.#draw(row, column);
      });
    });
    if (active) {
      this.focus(
        {
          row: Math.min(active.row, table.rows.length - 1),
          column: Math.min(active.column, table.align.length - 1),
        },
        "end",
      );
      this.#keepInView();
    }
  }

  /** Undo scrolls to the editor's own cursor, which is not in the table. */
  #keepInView(): void {
    this.#view.requestMeasure({
      read: () => this.#active && this.#cell(this.#active.row, this.#active.column),
      write: (cell) => cell?.scrollIntoView({ block: "nearest", inline: "nearest" }),
    });
  }

  #cell(row: number, column: number): HTMLElement | undefined {
    return this.#element.rows[row]?.cells[column];
  }

  /** The place in the table's source of a place in its active cell. */
  sourceAt(place: Range): number | null {
    const at = this.#active;
    const element = at && this.#cell(at.row, at.column);
    const cell = at && this.#table?.rows[at.row]?.cells[at.column];
    if (!element?.contains(place.startContainer) || !cell || !this.#table) return null;
    const before = document.createRange();
    before.selectNodeContents(element);
    before.setEnd(place.startContainer, place.startOffset);
    const source = this.#table.source.slice(cell.from, cell.to);
    return cell.from + sourceOffset(source, typed(element), before.toString().length);
  }

  #isActive(row: number, column: number): boolean {
    return this.#active?.row === row && this.#active.column === column;
  }

  #draw(row: number, column: number): void {
    const cell = this.#cell(row, column);
    if (!cell || !this.#table) return;
    const text = cellText(this.#table, row, column);
    if (/^[\p{L}\p{N} ,.]*$/u.test(text)) cell.textContent = text;
    else cell.replaceChildren(renderFragment(text, this.#options, { inline: true }));
  }

  #listen(): void {
    const { dom } = this;
    const remeasure = () => this.#view.requestMeasure();
    dom.addEventListener("load", remeasure, true);
    dom.addEventListener("error", remeasure, true);
    dom.addEventListener("mousedown", (event) => {
      const follows = event.metaKey || event.ctrlKey;
      if (follows && event.target instanceof Element && event.target.closest("a[href]")) {
        // Showing the cell's source would take the link away before the click follows it.
        event.preventDefault();
        return;
      }
      this.#pressed = cellOf(event.target) !== null;
    });
    dom.addEventListener("mouseup", () => {
      if (!this.#pressed) return;
      this.#pressed = false;
      this.#showSource();
    });
    dom.addEventListener("focusin", (event) => {
      const cell = cellOf(event.target);
      if (!cell) return;
      this.#active = { row: Number(cell.dataset.row), column: Number(cell.dataset.column) };
      current = this;
      dom.classList.add("md-table-active");
      if (!this.#pressed) this.#showSource();
      this.#markAlign();
    });
    dom.addEventListener("focusout", () => {
      const left = this.#active;
      this.#active = null;
      this.#composing = false;
      if (left) this.#draw(left.row, left.column);
      dom.classList.remove("md-table-active");
      if (current === this) current = null;
    });
    dom.addEventListener("compositionstart", () => {
      this.#composing = true;
    });
    dom.addEventListener("compositionend", () => {
      this.#composing = false;
      this.#commit();
    });
    dom.addEventListener("input", () => {
      if (!this.#composing) this.#commit();
    });
    dom.addEventListener("paste", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const text = event.clipboardData?.getData("text/plain") ?? "";
      this.#replaceSelection(text.trim().replace(/\s*\n\s*/g, " "));
    });
    dom.addEventListener("keydown", (event) => this.#keydown(event));
  }

  /** Shows the active cell as typed, with the cursor at the same letter. */
  #showSource(): void {
    const at = this.#active;
    const cell = at && this.#cell(at.row, at.column);
    if (!at || !cell || !this.#table) return;
    const text = cellText(this.#table, at.row, at.column);
    const shown = typed(cell);
    if (shown === text && cell.childElementCount === 0) return;
    const [start, end] = selectionIn(cell);
    cell.textContent = text;
    placeCaret(cell, sourceOffset(text, shown, start), sourceOffset(text, shown, end));
  }

  #commit(): void {
    const at = this.#active;
    const cell = at && this.#cell(at.row, at.column);
    if (!at || !cell || !this.#table) return;
    const text = typed(cell);
    if (text.trim() === cellText(this.#table, at.row, at.column)) return;
    this.#dispatch(setCell(this.#table, at.row, at.column, text), "input.type");
  }

  #dispatch(changes: readonly Change[], userEvent = "input.table"): void {
    const base = this.#view.posAtDOM(this.dom);
    this.#view.dispatch({
      changes: changes.map(({ from, to, insert }) => ({
        from: base + from,
        to: base + to,
        insert: this.#view.state.toText(insert.replaceAll("\n", this.#view.state.lineBreak)),
      })),
      userEvent,
      // A new row or column is one step to undo, apart from what is typed in it.
      annotations: userEvent === "input.table" ? isolateHistory.of("full") : [],
    });
  }

  #replaceSelection(text: string): void {
    this.#wrap(() => text);
  }

  /** Puts text in the active cell. False when no cell has the keyboard. */
  insert(text: string): boolean {
    if (!this.#active) return false;
    this.#replaceSelection(text);
    return true;
  }

  /** Replaces the selected text of the active cell; the result stays selected when it was. */
  #wrap(change: (selected: string) => string, inset = 0): void {
    const at = this.#active;
    const cell = at && this.#cell(at.row, at.column);
    if (!cell) return;
    const text = typed(cell);
    const [start, end] = selectionIn(cell);
    const insert = change(text.slice(start, end));
    cell.textContent = text.slice(0, start) + insert + text.slice(end);
    if (inset > 0) placeCaret(cell, start + inset, start + insert.length - inset);
    else placeCaret(cell, start + insert.length);
    this.#commit();
  }

  /** A formatting command for the cell. False when the command is not about text in a cell. */
  format(id: string): boolean {
    const markers: Record<string, string> = {
      "format.bold": "**",
      "format.italic": "*",
      "format.code": "`",
      "format.strikethrough": "~~",
      "format.highlight": "==",
      "format.math": "$",
    };
    const marker = markers[id];
    if (marker) this.#wrap((text) => marker + text + marker, marker.length);
    else if (id === "format.link") this.#wrap((text) => `[${text}]()`);
    return marker !== undefined || id.startsWith("format.") || id.startsWith("paragraph.");
  }

  run(id: string): void {
    const table = this.#table;
    if (!table) return;
    const rows = table.rows.length;
    const columns = table.align.length;
    const { row, column } = this.#active ?? { row: rows - 1, column: columns - 1 };
    const align = (wanted: Align) => {
      this.#dispatch(setAlign(table, column, table.align[column] === wanted ? null : wanted));
      this.focus({ row, column }, "end");
    };
    switch (id) {
      case "table.alignLeft":
        align("left");
        return;
      case "table.alignCenter":
        align("center");
        return;
      case "table.alignRight":
        align("right");
        return;
      case "table.rowBelow":
        this.#dispatch(insertRow(table, row));
        this.focus({ row: row + 1, column });
        return;
      case "table.addRow":
        this.#dispatch(insertRow(table, rows - 1));
        this.focus({ row: rows, column: 0 });
        return;
      case "table.columnRight":
        this.#dispatch(insertColumn(table, column + 1));
        this.focus({ row, column: column + 1 });
        return;
      case "table.addColumn":
        this.#dispatch(insertColumn(table, columns));
        this.focus({ row: 0, column: columns });
        return;
      case "table.deleteRow":
        this.#dispatch(deleteRow(table, row));
        this.focus({ row: Math.min(row, rows - 2), column });
        return;
      case "table.deleteColumn":
        this.#dispatch(deleteColumn(table, column));
        this.focus({ row, column: Math.min(column, columns - 2) });
        return;
    }
  }

  enter(last: boolean): void {
    this.focus({ row: last ? (this.#table?.rows.length ?? 1) - 1 : 0, column: 0 }, "start");
  }

  focus({ row, column }: Position, caret: Caret = "all"): void {
    const cell = this.#cell(Math.max(0, row), Math.max(0, column));
    if (!cell) return;
    cell.focus({ preventScroll: true });
    cell.scrollIntoView({ block: "nearest", inline: "nearest" });
    const { length } = typed(cell);
    placeCaret(cell, caret === "end" ? length : 0, caret === "start" ? 0 : length);
  }

  #leave(after: boolean): void {
    const view = this.#view;
    const from = view.posAtDOM(this.dom);
    const end = from + (this.#table?.source.length ?? 0);
    if (after && end >= view.state.doc.length) {
      view.dispatch({ changes: { from: end, insert: view.state.lineBreak }, userEvent: "input" });
    }
    if (!after && from === 0) return;
    view.focus();
    view.dispatch({
      selection: { anchor: after ? end + 1 : from - 1 },
      scrollIntoView: true,
      userEvent: "select",
    });
  }

  #keydown(event: KeyboardEvent): void {
    const at = this.#active;
    const cell = at && this.#cell(at.row, at.column);
    if (!at || !cell || !this.#table || isComposing(event)) return;
    const rows = this.#table.rows.length;
    const columns = this.#table.align.length;
    const { row, column } = at;
    const plain = !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey;
    const [start, end] = selectionIn(cell);
    const collapsed = start === end;
    const handled = (): boolean => {
      if (event.key === "Tab") {
        const index = row * columns + column + (event.shiftKey ? -1 : 1);
        if (index < 0) this.#leave(false);
        else if (index >= rows * columns) this.run("table.addRow");
        else this.focus({ row: Math.floor(index / columns), column: index % columns });
        return true;
      }
      if (event.key === "Enter") {
        if (event.metaKey || event.ctrlKey) this.run("table.rowBelow");
        else if (event.shiftKey) this.#replaceSelection("<br>");
        else if (row + 1 < rows) this.focus({ row: row + 1, column });
        else this.#leave(true);
        return true;
      }
      if (event.key === "Escape") {
        this.#leave(true);
        return true;
      }
      if (!plain) return false;
      if (event.key === "ArrowUp" && onEdgeLine(cell, false)) {
        if (row > 0) this.focus({ row: row - 1, column }, "end");
        else this.#leave(false);
        return true;
      }
      if (event.key === "ArrowDown" && onEdgeLine(cell, true)) {
        if (row + 1 < rows) this.focus({ row: row + 1, column }, "end");
        else this.#leave(true);
        return true;
      }
      if (event.key === "ArrowLeft" && collapsed && start === 0) {
        if (column > 0) this.focus({ row, column: column - 1 }, "end");
        else if (row > 0) this.focus({ row: row - 1, column: columns - 1 }, "end");
        else this.#leave(false);
        return true;
      }
      if (event.key === "ArrowRight" && collapsed && start === typed(cell).length) {
        if (column + 1 < columns) this.focus({ row, column: column + 1 }, "start");
        else if (row + 1 < rows) this.focus({ row: row + 1, column: 0 }, "start");
        else this.#leave(true);
        return true;
      }
      return false;
    };
    if (handled()) event.preventDefault();
  }

  #markAlign(): void {
    const align = this.#active && this.#table?.align[this.#active.column];
    for (const button of this.#bar.querySelectorAll("button")) {
      const id = button.dataset.command ?? "";
      if (id.startsWith("table.align")) {
        button.setAttribute("aria-pressed", String(id.slice(11).toLowerCase() === align));
      }
      if (id === "table.deleteRow") button.disabled = this.#active?.row === 0;
      if (id === "table.deleteColumn") button.disabled = this.#table?.align.length === 1;
    }
  }
}

function cellOf(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>("[data-column]") : null;
}

/** The text of a cell; browsers write some typed spaces as no-break spaces. */
function typed(cell: HTMLElement): string {
  return (cell.textContent ?? "").replaceAll("\u00a0", " ").replaceAll("\n", " ");
}

function selectionIn(cell: HTMLElement): [start: number, end: number] {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0) return [0, 0];
  const range = selection.getRangeAt(0);
  if (!cell.contains(range.startContainer) || !cell.contains(range.endContainer)) return [0, 0];
  const before = document.createRange();
  before.selectNodeContents(cell);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  return [start, start + range.toString().length];
}

function placeCaret(cell: HTMLElement, start: number, end = start): void {
  const text = cell.firstChild;
  const selection = document.getSelection();
  if (!selection) return;
  if (text instanceof Text) {
    selection.setBaseAndExtent(
      text,
      Math.min(start, text.length),
      text,
      Math.min(end, text.length),
    );
  } else if (text) selection.selectAllChildren(cell);
  else selection.collapse(cell, 0);
}

/** Where a letter of the formatted text is in the source, stepping over the symbols between. */
export function sourceOffset(source: string, shown: string, offset: number): number {
  let index = 0;
  for (let seen = 0; seen < offset && index < source.length; index++) {
    if (source[index] === shown[seen]) seen++;
  }
  return index;
}

/** Whether the cursor is on the cell's first or last line, so an arrow key leaves it. */
function onEdgeLine(cell: HTMLElement, last: boolean): boolean {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0) return true;
  const caret = selection.getRangeAt(0).getBoundingClientRect();
  if (caret.height === 0) return true;
  const box = cell.getBoundingClientRect();
  return last ? box.bottom - caret.bottom < caret.height : caret.top - box.top < caret.height;
}
