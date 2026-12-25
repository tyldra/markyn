/** A Markdown table as positions in its source, so an edit changes only what it is about. */
export type Align = "left" | "center" | "right" | null;

export interface Cell {
  /** The cell between its pipes, spaces included. */
  readonly start: number;
  readonly end: number;
  /** Its text without the spaces around it. */
  readonly from: number;
  readonly to: number;
}

interface Row {
  readonly from: number;
  readonly to: number;
  readonly cells: readonly Cell[];
}

export interface Table {
  readonly source: string;
  /** The header first, then the body. */
  readonly rows: readonly Row[];
  readonly delimiter: Row;
  readonly align: readonly Align[];
}

export interface Change {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

function parseRow(line: string, offset: number): Row {
  const cells: Cell[] = [];
  const last = line.trimEnd().length;
  let start = line.length - line.trimStart().length;
  if (line[start] === "|") start++;
  const add = (end: number) => {
    const inner = line.slice(start, end);
    const lead = inner.trim() === "" ? Math.min(1, inner.length) : inner.search(/\S/);
    const from = start + lead;
    const to = from + inner.trim().length;
    cells.push({ start: offset + start, end: offset + end, from: offset + from, to: offset + to });
    start = end + 1;
  };
  for (let index = start; index < last; index++) {
    if (line[index] === "\\") index++;
    else if (line[index] === "|") add(index);
  }
  if (start < last) add(last);
  return { from: offset, to: offset + last, cells };
}

export function parseTable(source: string): Table | null {
  let offset = 0;
  const lines = source.split("\n").map((line) => {
    const row = parseRow(line, offset);
    offset += line.length + 1;
    return row;
  });
  const [header, delimiter, ...body] = lines;
  if (!header || !delimiter) return null;
  const align = header.cells.map((_, column): Align => {
    const cell = delimiter.cells[column];
    const text = cell ? source.slice(cell.from, cell.to) : "";
    if (text.startsWith(":") && text.endsWith(":")) return "center";
    if (text.endsWith(":")) return "right";
    return text.startsWith(":") ? "left" : null;
  });
  return { source, rows: [header, ...body], delimiter, align };
}

/** What a person types in a cell. Markdown needs a backslash before a pipe there; people do not. */
export function cellText(table: Table, row: number, column: number): string {
  const cell = table.rows[row]?.cells[column];
  return cell ? table.source.slice(cell.from, cell.to).replace(/\\\|/g, "|") : "";
}

const endsWithPipe = (table: Table, row: Row) =>
  /(^|[^\\])\|$/.test(table.source.slice(row.from, row.to));

export function setCell(table: Table, row: number, column: number, text: string): Change[] {
  const line = table.rows[row];
  if (!line) return [];
  const insert = text
    .trim()
    .replace(/\s*\n\s*/g, " ")
    .replace(/\|/g, "\\|");
  const cell = line.cells[column];
  if (!cell) {
    // The row is shorter than the header, which Markdown allows.
    const empty = "  |".repeat(column - line.cells.length);
    const lead = endsWithPipe(table, line) ? "" : " |";
    return [{ from: line.to, to: line.to, insert: `${lead}${empty} ${insert} |` }];
  }
  if (cell.start === cell.end) return [{ from: cell.start, to: cell.end, insert: ` ${insert} ` }];
  // Take from, or give back to, the padding after the text, so columns that line up still do.
  const padding = cell.end - cell.to;
  const spare = Math.max(0, padding - 1);
  const grown = insert.length - (cell.to - cell.from);
  const uniform = isPadded(table, column);
  const change = uniform ? Math.max(-spare, -grown) : 0;
  const to = change < 0 ? cell.to - change : cell.to;
  return [{ from: cell.from, to, insert: insert + " ".repeat(Math.max(0, change)) }];
}

function isPadded(table: Table, column: number): boolean {
  const widths = [...table.rows, table.delimiter].map((row) => {
    const cell = row.cells[column];
    return cell ? cell.end - cell.start : -1;
  });
  return widths.filter((width) => width === widths.at(-1)).length === widths.length;
}

/** Adds an empty row below the given one. */
export function insertRow(table: Table, below: number): Change[] {
  const line = below === 0 ? table.delimiter : table.rows[below];
  if (!line) return [];
  const cells = table.align.map((_, column) => {
    const cell = table.delimiter.cells[column];
    return " ".repeat(cell && isPadded(table, column) ? Math.max(2, cell.end - cell.start) : 2);
  });
  const indent = /^\s*/.exec(table.source.slice(line.from, line.to))?.[0] ?? "";
  return [{ from: line.to, to: line.to, insert: `\n${indent}|${cells.join("|")}|` }];
}

export function deleteRow(table: Table, row: number): Change[] {
  const line = table.rows[row];
  // Markdown has no table without a header.
  if (!line || row === 0) return [];
  return [{ from: line.from - 1, to: line.to, insert: "" }];
}

/** Adds an empty column before the given one; past the last, at the end. */
export function insertColumn(table: Table, before: number): Change[] {
  return [...table.rows, table.delimiter].flatMap((row) => {
    const blank = row === table.delimiter ? " --- " : "  ";
    const cell = row.cells[before];
    if (cell) {
      const lead = table.source[cell.start - 1] === "|" ? "" : "|";
      return [{ from: cell.start, to: cell.start, insert: `${lead}${blank}|` }];
    }
    if (row.cells.length < before) return [];
    const lead = endsWithPipe(table, row) ? "" : " |";
    return [{ from: row.to, to: row.to, insert: `${lead}${blank}|` }];
  });
}

export function deleteColumn(table: Table, column: number): Change[] {
  if (table.align.length < 2) return [];
  return [...table.rows, table.delimiter].flatMap((row) => {
    const cell = row.cells[column];
    if (!cell) return [];
    const pipeAfter = table.source[cell.end] === "|";
    return [
      {
        from: pipeAfter ? cell.start : cell.start - 1,
        to: pipeAfter ? cell.end + 1 : cell.end,
        insert: "",
      },
    ];
  });
}

export function setAlign(table: Table, column: number, align: Align): Change[] {
  const cell = table.delimiter.cells[column];
  if (!cell) return [];
  const width = Math.max(3, cell.to - cell.from);
  const left = align === "left" || align === "center" ? ":" : "";
  const right = align === "right" || align === "center" ? ":" : "";
  const dashes = "-".repeat(Math.max(1, width - left.length - right.length));
  return [{ from: cell.from, to: cell.to, insert: left + dashes + right }];
}
