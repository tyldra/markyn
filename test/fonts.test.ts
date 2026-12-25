import { expect, test } from "bun:test";
import { fontStack } from "../src/fonts";

test("quotes names, so ones with digits or spaces work", () => {
  expect(fontStack("Source Sans 3")).toBe('"Source Sans 3"');
  expect(fontStack("'Avenir Next', Georgia, serif")).toBe('"Avenir Next", "Georgia", serif');
});

test("keeps the system's own fonts as keywords", () => {
  expect(fontStack("system-ui")).toBe("system-ui");
  expect(fontStack("ui-monospace")).toBe("ui-monospace");
});

test("a name cannot leave its quotes or an exported page's styles", () => {
  expect(fontStack('x"; } </style><script>')).not.toMatch(/[<>;"]{2}|<|>/);
  expect(fontStack(" , ")).toBe("");
});
