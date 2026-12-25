import { describe, expect, test } from "bun:test";
import { EditorState } from "@codemirror/state";
import commandList from "../src/commands.json";
import { displayKey, matches, parseKey } from "../src/keys";
import { lineSeparatorFor } from "../src/lineEndings";
import { resolveMedia, resolveSrcset, slug } from "../src/urls";

describe("line endings", () => {
  test.each(["a\nb\n", "a\r\nb\r\n", "a\r\nb\nc", "a\rb\nc", "no end", ""])(
    "%j comes back unchanged",
    (text) => {
      const state = EditorState.create({
        doc: text,
        extensions: EditorState.lineSeparator.of(lineSeparatorFor(text)),
      });
      expect(state.sliceDoc()).toBe(text);
    },
  );
});

describe("image addresses", () => {
  const base = "markyn://localhost";
  const media = (src: string, remote = true) => resolveMedia(src, "/notes/my work", remote, base);

  test("relative paths start at the document's folder", () => {
    expect(media("img/a.png")).toBe(`${base}/file/notes/my%20work/img/a.png`);
    expect(media("../a%20b.png?raw=true")).toBe(`${base}/file/notes/a%20b.png`);
    expect(media("/abs/#1.png".replace("#", "%23"))).toBe(`${base}/file/abs/%231.png`);
  });

  test("web images follow the setting, and other schemes never load", () => {
    expect(media("https://example.com/a.png")).toBe("https://example.com/a.png");
    expect(media("https://example.com/a.png", false)).toBeNull();
    expect(media("javascript:alert(1)")).toBeNull();
    expect(media("http://example.com/a.png")).toBe("https://example.com/a.png");
    expect(media("~/Pictures/a.png")).toBe(`${base}/file/~/Pictures/a.png`);
    expect(resolveMedia("~/a.png", null, true, base)).toBe(`${base}/file/~/a.png`);
  });

  test("an unsaved document has no folder to look in", () => {
    expect(resolveMedia("a.png", null, true, base)).toBeNull();
  });

  test("every candidate of a srcset is resolved", () => {
    expect(resolveSrcset("a.png 1x, b.png 2x", "/n", true, base)).toBe(
      `${base}/file/n/a.png 1x, ${base}/file/n/b.png 2x`,
    );
  });
});

test("heading anchors match GitHub's", () => {
  expect(slug("What's new in 2.0?")).toBe("whats-new-in-20");
  expect(slug("Über uns")).toBe("über-uns");
});

describe("shortcuts", () => {
  const press = (key: string, code: string, modifiers: Partial<KeyboardEvent> = {}) => ({
    key,
    code,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...modifiers,
  });
  const hits = (text: string, event: ReturnType<typeof press>, mac = true) => {
    const chord = parseKey(text, mac);
    return chord !== null && matches(chord, event);
  };

  test("Mod is Command on a Mac and Control elsewhere", () => {
    expect(hits("Mod-/", press("/", "Slash", { metaKey: true }))).toBe(true);
    expect(hits("Mod-/", press("/", "Slash", { ctrlKey: true }))).toBe(false);
    expect(hits("Mod-/", press("/", "Slash", { ctrlKey: true }), false)).toBe(true);
  });

  test("a German keyboard types the slash with Shift", () => {
    expect(hits("Mod-/", press("/", "Digit7", { metaKey: true, shiftKey: true }))).toBe(true);
  });

  test("plain and shifted letters stay apart", () => {
    expect(hits("Mod-s", press("S", "KeyS", { metaKey: true, shiftKey: true }))).toBe(false);
    expect(hits("Mod-Shift-s", press("S", "KeyS", { metaKey: true, shiftKey: true }))).toBe(true);
  });

  test("every default shortcut can be read, and none is used twice", () => {
    const keys = commandList.map(({ key }) => key).filter(Boolean);
    for (const key of keys) expect(displayKey(key, true)).not.toBe("");
    expect(new Set(keys).size).toBe(keys.length);
  });
});
