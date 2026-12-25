import { describe, expect, test } from "bun:test";
import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { markdownSupport } from "../src/language";
import { findBlocks } from "../src/preview/blocks";

function parse(doc: string): { state: EditorState; nodes: string[] } {
  const state = EditorState.create({ doc, extensions: [markdownSupport] });
  const nodes: string[] = [];
  ensureSyntaxTree(state, doc.length, 5000)?.iterate({
    enter: ({ name, from, to }) => {
      nodes.push(`${name}:${doc.slice(from, to)}`);
    },
  });
  return { state, nodes };
}

describe("elements beyond CommonMark", () => {
  test.each([
    ["a ==b *c*== d", "Highlight:==b *c*=="],
    ["text[^1] more", "FootnoteReference:[^1]"],
    ["[^1]: word", "FootnoteLabel:[^1]: "],
    ["H~2~O", "Subscript:~2~"],
    ["$$\na\n$$", "BlockMath:$$\na\n$$"],
    ["is $x$ here", "InlineMath:$x$"],
  ])("%j", (doc, node) => {
    expect(parse(doc).nodes).toContain(node);
  });

  test.each(["a == b == c", "$5 or $6", "a $$ b"])("%j is only text", (doc) => {
    const names = parse(doc).nodes.map((node) => node.split(":")[0]);
    expect(names).not.toContain("Highlight");
    expect(names).not.toContain("InlineMath");
    expect(names).not.toContain("BlockMath");
  });
});

describe("blocks", () => {
  const kinds = (doc: string) =>
    findBlocks(parse(doc).state).map(({ kind, depth }) => `${kind} ${depth}`);

  test("a table in a list is drawn at the list's depth", () => {
    expect(kinds("- a\n\n  | b |\n  | - |\n  | c |\n")).toEqual(["table 1"]);
  });

  test("a table of contents stands on a line of its own", () => {
    expect(kinds("[TOC]\n\n# a")).toEqual(["toc 0"]);
    expect(kinds("see [TOC] here")).toEqual([]);
  });

  test("only mermaid code becomes a diagram", () => {
    const fence = "```";
    expect(kinds(`${fence}mermaid\npie\n${fence}\n\n${fence}js\n1\n${fence}`)).toEqual([
      "diagram 0",
    ]);
  });
});
