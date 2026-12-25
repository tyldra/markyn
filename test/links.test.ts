import { expect, test } from "bun:test";
import { syntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { markdownSupport } from "../src/language";
import { linkAddress } from "../src/links";

function addressIn(text: string): string | null | undefined {
  const state = EditorState.create({ doc: text, extensions: markdownSupport });
  let address: string | null | undefined;
  syntaxTree(state).iterate({
    enter: ({ name, node }) => {
      if (name === "Link") address ??= linkAddress(state, node);
    },
  });
  return address;
}

test("a link leads where it or its reference says", () => {
  expect(addressIn("[a](https://a.example)")).toBe("https://a.example");
  expect(addressIn("[a](<b c.md>)")).toBe("b c.md");
  expect(addressIn("[a][Spec]\n\n[spec]: https://b.example")).toBe("https://b.example");
  expect(addressIn("[spec][]\n\n[spec]: <https://c.example>")).toBe("https://c.example");
  expect(addressIn("[a][none]")).toBeNull();
});

test("a link in a table cell is found in the text", () => {
  expect(addressIn("| a |\n| --- |\n| [b](https://d.example) |")).toBe("https://d.example");
});
