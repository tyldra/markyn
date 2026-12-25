import { describe, expect, test } from "bun:test";
import { matchMath } from "../src/math";
import { sourceOffset } from "../src/preview/table";
import {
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
} from "../src/preview/tableModel";

function change(source: string, make: (table: Table) => Change[]): string {
  const table = parseTable(source);
  if (!table) throw new Error("not a table");
  return make(table)
    .toSorted((a, b) => b.from - a.from)
    .reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), source);
}

const padded = "| Name | Size |\n| ---- | ---: |\n| one  | 1    |\n| two  | 2    |";
const bare = "a|b\n-|-\n1|2";

describe("editing a table", () => {
  test("a cell edit changes that cell and nothing else", () => {
    expect(change("|a|b|\n|-|-|\n|1|  2 |", (table) => setCell(table, 1, 0, "10"))).toBe(
      "|a|b|\n|-|-|\n|10|  2 |",
    );
  });

  test("columns that line up still do", () => {
    expect(change(padded, (table) => setCell(table, 1, 0, "four"))).toContain("| four | 1    |");
    expect(change(padded, (table) => setCell(table, 1, 0, "x"))).toContain("| x    | 1    |");
  });

  test("a pipe someone types stays inside its cell", () => {
    const after = change(padded, (table) => setCell(table, 1, 1, "a|b"));
    expect(after).toContain("a\\|b");
    const table = parseTable(after);
    expect(table && cellText(table, 1, 1)).toBe("a|b");
  });

  test("a row shorter than the header can be filled in", () => {
    expect(change("|a|b|c|\n|-|-|-|\n|1|", (table) => setCell(table, 1, 2, "x"))).toBe(
      "|a|b|c|\n|-|-|-|\n|1|  | x |",
    );
  });

  test("rows and columns come and go", () => {
    expect(change(padded, (table) => insertRow(table, 0)).split("\n")[2]).toBe("|      |      |");
    expect(change(padded, (table) => deleteRow(table, 1))).not.toContain("one");
    expect(change(padded, (table) => deleteRow(table, 0))).toBe(padded);
    expect(change(padded, (table) => deleteColumn(table, 1))).toBe(
      "| Name |\n| ---- |\n| one  |\n| two  |",
    );
  });

  test.each([0, 1, 2])("a new column %i keeps every row the same length", (at) => {
    for (const source of [padded, bare]) {
      const table = parseTable(change(source, (table) => insertColumn(table, at)));
      expect(table?.delimiter.cells).toHaveLength(3);
      for (const row of table?.rows.slice(1) ?? []) {
        expect(row.cells).toHaveLength(3);
      }
    }
  });

  test("alignment is written in the line of dashes", () => {
    expect(change(padded, (table) => setAlign(table, 0, "center"))).toContain("| :--: | ---: |");
    expect(change(padded, (table) => setAlign(table, 1, null))).toContain("| ---- | ---- |");
  });
});

test("the cursor stays at the letter that was clicked", () => {
  expect(sourceOffset("a **bold** b", "a bold b", 4)).toBe(6);
});

describe("math", () => {
  test("formulas are found", () => {
    expect(matchMath("$x^2$ is")).toEqual({ length: 5, tex: "x^2", display: false });
    expect(matchMath("$$a+b$$")).toEqual({ length: 7, tex: "a+b", display: true });
  });

  test.each(["$5 and $10", "$5-$10", "$ x $", "$a"])("money in %j is not math", (text) => {
    expect(matchMath(text)).toBeNull();
  });
});
