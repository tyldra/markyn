import { expect, test } from "bun:test";
import { choose, notices, type Package } from "./notices";

const made: Package = {
  name: "made-up",
  version: "1.0.0",
  license: "ISC",
  authors: "",
  address: "https://example.com/made-up",
  texts: ["The text of its license\n"],
};

test("one accepted side of a choice is enough, and every part of an AND is needed", () => {
  expect(choose("MIT OR GPL-3.0-only")).toEqual(["MIT"]);
  expect(choose("LGPL-2.1-or-later/Apache-2.0")).toEqual(["Apache-2.0"]);
  expect(choose("(MIT OR Apache-2.0) AND Unicode-3.0")).toEqual(["MIT", "Unicode-3.0"]);
  expect(choose("Apache-2.0 WITH LLVM-exception")).toEqual(["Apache-2.0 WITH LLVM-exception"]);
  expect(choose("GPL-3.0-only")).toBeNull();
  expect(choose("MIT AND GPL-3.0-only")).toBeNull();
  expect(() => choose("(MIT OR ISC")).toThrow("not a license expression");
});

test("a license nobody accepted stops the release and names the package", () => {
  const license = "GPL-3.0-only";
  expect(() => notices([made, { ...made, name: "copyleft", license }])).toThrow(
    'copyleft 1.0.0: "GPL-3.0-only" is not an accepted license',
  );
  expect(() => notices([{ ...made, license: "" }])).toThrow("made-up 1.0.0");
});

test("a package that only names its license still gets a text, or stops the release", () => {
  const text = notices([{ ...made, license: "MIT", authors: "Ada Example", texts: [] }]);
  expect(text).toContain("Copyright (c) Ada Example");
  expect(text).toContain("Permission is hereby granted");
  expect(() => notices([{ ...made, texts: [] }])).toThrow("made-up 1.0.0: no text of ISC");
});

test("packages with the same text share it", () => {
  const text = notices([made, { ...made, name: "another" }]);
  expect(text.split("The text of its license")).toHaveLength(2);
  expect(text).toContain("another 1.0.0 (ISC)");
  expect(text).toContain("made-up 1.0.0 (ISC)");
});
