import { expect, spyOn, test } from "bun:test";
import "./setup";
import { syntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { defaultSettings } from "../src/config";
import { convertiblePage } from "../src/export";
import { renderFragment } from "../src/html";
import { markdownSupport, mdxSupport } from "../src/language";
import { codeLines, inlineCode, isMdx } from "../src/mdx";

const count = (text: string) => {
  const lines = text.split("\n");
  return codeLines((index) => lines[index]);
};
function nodes(doc: string, extensions = mdxSupport) {
  const found: string[] = [];
  syntaxTree(EditorState.create({ doc, extensions })).iterate({
    enter: ({ name, from, to }) => {
      if (/^Mdx|Strong|CodeBlock|HTMLBlock/.test(name))
        found.push(`${name}: ${doc.slice(from, to)}`);
    },
  });
  return found;
}
const context = { dir: "/", remoteImages: false, mediaBase: "", mdx: true };
const html = (source: string, mdx = true) => {
  const box = document.createElement("div");
  box.append(renderFragment(source, { ...context, mdx }));
  return box;
};

test("knows an MDX file by its name", () => {
  expect(isMdx("Page.MDX")).toBe(true);
  expect(isMdx("page.md")).toBe(false);
});

test("finds where code ends", () => {
  expect(count('import { A } from "a";\n\ntext')).toBe(1);
  expect(count("export const a = {\n  b: 1,\n\n  c: 2,\n};\n\ntext")).toBe(5);
  expect(count('<Card\n  title="a > b"\n  on={() => x}\n>\ntext')).toBe(4);
  expect(count("{/* it's\nfine */}\ntext")).toBe(2);
  expect(count("<Tabs>\n<Tab>\ntext")).toBe(2);
});

test("leaves text alone", () => {
  for (const text of [
    "import duties went up",
    "export of goods",
    "<https://example.com>",
    "a < b",
    "<kbd>K</kbd> opens it",
  ]) {
    expect(count(text)).toBe(0);
  }
  expect(inlineCode("<kbd>K</kbd>")).toBe(0);
  expect(inlineCode("{open")).toBe(0);
});

test("an unfinished tag does not take the rest of the page", () => {
  expect(count("<Card title=\n\n# Heading")).toBe(1);
});

test("text between components is Markdown, also when indented", () => {
  expect(nodes("<Card>\n    **bold** {year}\n</Card>")).toEqual([
    "MdxCode: <Card>",
    "StrongEmphasis: **bold**",
    "MdxInline: {year}",
    "MdxCode: </Card>",
  ]);
});

test("a Markdown file is read as before", () => {
  expect(nodes("<div>\n{a}\n</div>\n\n    code", markdownSupport)).toEqual([
    "HTMLBlock: <div>\n{a}\n</div>",
    "CodeBlock: code",
  ]);
  expect(html("{a} <b>c</b>", false).textContent?.trim()).toBe("{a} c");
});

test("exported pages show components instead of dropping them", () => {
  const page = html(
    '<Chart data={[1]} />\n\nA <Badge tone="new" /> and **bold**\n\n| a |\n| - |\n| <Icon /> |',
  );
  expect(page.querySelector("[data-language=jsx]")?.textContent).toBe("<Chart data={[1]} />\n");
  expect([...page.querySelectorAll("p code, td code")].map((code) => code.textContent)).toEqual([
    '<Badge tone="new" />',
    "<Icon />",
  ]);
  expect(page.querySelector("strong")?.textContent).toBe("bold");
});

test("the name of an exported file decides whether its components are shown", async () => {
  const config = {
    settings: defaultSettings,
    userThemes: [],
    iconFiles: [],
    hasUserCSS: false,
    keymap: {},
    revision: 0,
    problems: [],
  };
  const exported = (name: string) =>
    convertiblePage({
      text: '<Chart data={[1]} />\n\n[^1] is a note.\n\n[^1]: With <Badge tone="new" /> in it.\n',
      name,
      config,
      context: { dir: "/", remoteImages: false, mediaBase: "" },
    });
  const styles = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(async () => new Response(""), { preconnect() {} }),
  );
  const [component, plain] = [await exported("a.mdx"), await exported("a.md")];
  styles.mockRestore();
  expect(component).toContain("&lt;Chart data={[1]} /&gt;");
  expect(component).toContain("&lt;Badge tone=");
  expect(plain).not.toContain("Chart");
});
