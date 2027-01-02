import { describe, expect, test } from "bun:test";
import { defaultSettings } from "../src/config";
import { Editor } from "../src/editor";
import { edits } from "../src/format";
import { leavesElementOpen, renderFragment } from "../src/html";
import { findBlocks } from "../src/preview/blocks";
import { decorateInline } from "../src/preview/inline";

const media = "markyn://localhost";

function open(text: string): { editor: Editor; dirty: () => boolean } {
  let dirty = false;
  const editor = new Editor(
    document.body,
    { text, name: "note.md", dir: "/notes" },
    defaultSettings,
    media,
    {
      dirty: (value) => {
        dirty = value;
      },
      content() {},
      scrolled() {},
      openLink() {},
      run() {},
      linkTargets: async () => [],
    },
  );
  return { editor, dirty: () => dirty };
}

/** The text as the preview shows it: without what is hidden. */
function shown(editor: Editor): string {
  const { state } = editor.view;
  let text = "";
  let position = 0;
  decorateInline(state, [{ from: 0, to: state.doc.length }]).between(
    0,
    state.doc.length,
    (from, to, { spec }) => {
      if (from === to || spec.class !== undefined || spec.tagName !== undefined) return;
      if (from < position) return;
      text += state.sliceDoc(position, from) + (spec.widget?.text ?? "");
      position = to;
    },
  );
  return text + state.sliceDoc(position);
}

const click = (editor: Editor, at: number) =>
  editor.view.dispatch({ selection: { anchor: at }, userEvent: "select.pointer" });

describe("the preview", () => {
  test("a file opens fully formatted", () => {
    const { editor } = open("# Title\n\nSome **bold** and [a link](b.md).");
    expect(shown(editor)).toBe("Title\n\nSome bold and a link.");
  });

  test("symbols show only where the cursor is", () => {
    const { editor } = open("Some **bold** and *thin* words");
    click(editor, 9);
    expect(shown(editor)).toBe("Some **bold** and thin words");
    click(editor, 20);
    expect(shown(editor)).toBe("Some bold and *thin* words");
    click(editor, 0);
    expect(shown(editor)).toBe("Some bold and thin words");
  });

  test("code keeps its symbols", () => {
    const { editor } = open("a\n\n```\n**x**\n```\n");
    expect(shown(editor)).toContain("**x**");
  });

  test("HTML split by blank lines is one block until its element closes", () => {
    const { editor } = open("<details>\n\nInside **it**\n\n</details>\n\nAfter");
    const blocks = findBlocks(editor.view.state);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.to).toBe("<details>\n\nInside **it**\n\n</details>".length);
  });
});

describe("the file", () => {
  const text = "* odd   list\r\n\r\n|a|b|\r\n|-|-|\r\n|1|2|\r\n\r\nTitle\r\n===\r\n";

  test("opening, reading and switching to source changes nothing", () => {
    const { editor, dirty } = open(text);
    click(editor, 5);
    editor.setModes({ source: true });
    editor.setModes({ source: false });
    expect(editor.text).toBe(text);
    expect(dirty()).toBe(false);
  });

  test("undoing back to the saved text is not a change", () => {
    const { editor, dirty } = open(text);
    editor.view.dispatch({ changes: { from: 0, insert: "x" }, userEvent: "input.type" });
    expect(dirty()).toBe(true);
    edits["edit.undo"]?.(editor.view);
    expect(dirty()).toBe(false);
  });

  test("another program's version replaces the text and counts as saved", () => {
    const { editor, dirty } = open("one two three");
    editor.replaceText("one 2 three");
    expect(editor.text).toBe("one 2 three");
    expect(dirty()).toBe(false);
  });
});

describe("formatting", () => {
  test("bold goes on and comes off around the same word", () => {
    const { editor } = open("some word here");
    click(editor, 7);
    edits["format.bold"]?.(editor.view);
    expect(editor.text).toBe("some **word** here");
    edits["format.bold"]?.(editor.view);
    expect(editor.text).toBe("some word here");
  });

  test("a heading replaces the list marker, and again removes it", () => {
    const { editor } = open("- item");
    edits["paragraph.heading2"]?.(editor.view);
    expect(editor.text).toBe("## item");
    edits["paragraph.heading2"]?.(editor.view);
    expect(editor.text).toBe("item");
  });
});

// That scripts and handlers are removed is checked in the real web view (src/smoke.ts): happy-dom
// does not parse HTML closely enough for DOMPurify to work.
describe("HTML in documents", () => {
  const render = (source: string) => {
    const element = document.createElement("div");
    const context = { dir: "/notes", remoteImages: true, mediaBase: media, mdx: false };
    element.append(renderFragment(source, context));
    return element;
  };

  test("dark pictures load from the document's folder", () => {
    const element = render(
      '<picture><source media="(prefers-color-scheme: dark)" srcset="d.png"><img src="l.png"></picture>',
    );
    expect(element.querySelector("source")?.getAttribute("srcset")).toBe(
      `${media}/file/notes/d.png`,
    );
    expect(element.querySelector("img")?.getAttribute("src")).toBe(`${media}/file/notes/l.png`);
  });

  test("open elements are noticed, optional end tags are not", () => {
    expect(leavesElementOpen("<table><tr><td>x")).toBe(true);
    expect(leavesElementOpen("<p>one<br><img src=a>")).toBe(false);
  });
});
