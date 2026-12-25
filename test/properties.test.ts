import { describe, expect, test } from "bun:test";
import {
  add,
  type Change,
  type Property,
  parseProperties,
  propertiesEnd,
  remove,
  rename,
  setItems,
  setValue,
} from "../src/properties";
import { relativePath } from "../src/urls";

const wrap = (body: string) => `---\n${body}\n---`;
const parse = (body: string) => parseProperties(wrap(body)) ?? [];
const first = (body: string) => parse(body)[0] as Property;
const apply = (body: string, change: Change | null) => {
  const source = wrap(body);
  if (!change) return null;
  return (source.slice(0, change.from) + change.insert + source.slice(change.to)).slice(4, -4);
};

describe("reading properties", () => {
  test.each([
    ["type: agenda", { kind: "text", text: "agenda", quote: "" }],
    ['title: "a: \\"b\\""', { kind: "text", text: 'a: "b"', quote: '"' }],
    ["title: 'it''s'", { kind: "text", text: "it's", quote: "'" }],
    ["empty:", { kind: "text", text: "", quote: "" }],
    ["done: true", { kind: "flag", on: true }],
    ["due: 2026-12-24", { kind: "date", text: "2026-12-24" }],
    ["url: https://a.b/c#d", { kind: "text", text: "https://a.b/c#d", quote: "" }],
    ["note: a # comment", { kind: "text", text: "a", quote: "" }],
    ["map: {a: 1}", { kind: "other", text: "{a: 1}" }],
    ["map:\n  a: 1", { kind: "other", text: "a: 1" }],
    ["text: |\n  one\n  two", { kind: "other", text: "|\n  one\n  two" }],
  ])("%j", (body, value) => {
    expect(first(body).value).toEqual(value as Property["value"]);
  });

  test("lists on one line or several", () => {
    for (const body of ['tags: [a, "b, c"]', 'tags:\n  - a\n  - "b, c"', 'tags:\n- a\n- "b, c"']) {
      const { value } = first(body);
      expect(value.kind === "list" && value.items.map(({ text }) => text)).toEqual(["a", "b, c"]);
    }
  });

  test("other text is not properties", () => {
    expect(parseProperties("---\njust words\n---")).toBeNull();
    expect(parseProperties("---\na: b")).toBeNull();
  });
});

describe("changing properties", () => {
  test.each([
    ["a:   b # why", "c", "a:   c # why"],
    ["a: 'b'", "it's", "a: 'it''s'"],
    ["a: b", "x: y", 'a: "x: y"'],
    ["a: b", "", "a:"],
    ["a:", "b", "a: b"],
  ])("%j set to %j", (body, text, result) => {
    expect(apply(body, setValue(first(body), text))).toBe(result);
  });

  test("a list keeps its layout and its other items as written", () => {
    const items = (body: string) => {
      const { value } = first(body);
      return value.kind === "list" ? value.items : [];
    };
    const line = "tags: ['a', b]";
    expect(apply(line, setItems(first(line), [...items(line), { text: "c, d" }]))).toBe(
      "tags: ['a', b, \"c, d\"]",
    );
    const block = "tags:\n  - 'a'\n  - b";
    expect(apply(block, setItems(first(block), [...items(block), { text: "c" }]))).toBe(
      "tags:\n  - 'a'\n  - b\n  - c",
    );
    expect(apply(block, setItems(first(block), []))).toBe("tags: []");
  });

  test("names are added, changed and removed", () => {
    const body = "a: 1\nb: 2";
    const properties = parse(body);
    expect(apply(body, add(wrap(body), properties, "c"))).toBe("a: 1\nb: 2\nc:");
    expect(add(wrap(body), properties, "a")).toBeNull();
    expect(add(wrap(body), properties, "- a")).toBeNull();
    expect(apply(body, rename(properties, properties[1] as Property, "z"))).toBe("a: 1\nz: 2");
    expect(apply(body, remove(properties[0] as Property))).toBe("b: 2");
  });
});

describe("properties inside a page", () => {
  const end = (text: string, start = 1) => {
    const lines = text.split("\n");
    return propertiesEnd((number) => lines[number - 1], start);
  };

  test("are found, with a blank line before the end or without", () => {
    expect(end("---\ntype: agenda\n---")).toBe(3);
    expect(end("---\ntype: agenda\n\n---")).toBe(4);
  });

  test("are not mistaken for text between two rules", () => {
    expect(end("---\n\nSome text\n\n---")).toBeNull();
    expect(end("---\nNote: this is a sentence.\n---")).toBeNull();
    expect(end("---\ntype: agenda\nand some words\n---")).toBeNull();
    expect(end("text\n---\ntype: agenda\n---", 2)).toBeNull();
  });
});

test("links lead from one file to another", () => {
  expect(relativePath("a/b.md", "a/c.md")).toBe("c.md");
  expect(relativePath("a/b.md", "d/c.md")).toBe("../d/c.md");
  expect(relativePath("b.md", "d/c.md")).toBe("d/c.md");
});
