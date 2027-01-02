import { describe, expect, test } from "bun:test";
import { openSearchPanel, SearchQuery, setSearchQuery } from "@codemirror/search";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { describeMatches, find, findMatches } from "../src/find";

const state = EditorState.create({ doc: "one two One\ntwo a.b axb" });
const say = (search: string, at = 0, options = {}) => {
  const query = new SearchQuery({ search, literal: true, ...options });
  const matches = findMatches(state, query);
  return describeMatches(query, matches, matches[at] ?? { from: 0, to: 0 });
};

describe("find", () => {
  test("says which match is selected, out of how many", () => {
    expect(say("one")).toBe("1 of 2");
    expect(say("two", 1)).toBe("2 of 2");
  });

  test("says how many there are when none is selected", () => {
    expect(say("two", 9)).toBe("2 found");
  });

  test("options narrow the matches", () => {
    expect(say("one", 0, { caseSensitive: true })).toBe("1 of 1");
    expect(say("a.b")).toBe("1 of 1");
    expect(say("a.b", 0, { regexp: true })).toBe("1 of 2");
  });

  test("nothing, no result and a mistake are told apart", () => {
    expect(say("")).toBe("");
    expect(say("zebra")).toBe("No results");
    expect(say("(", 0, { regexp: true })).toBe("Not valid");
  });
});

test("Enter that accepts a word of an input method does not leave the field", () => {
  const view = new EditorView({ doc: "一 一", extensions: find, parent: document.body });
  openSearchPanel(view);
  view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: "一", literal: true })) });
  const before = view.state.selection.main;
  const field = view.dom.querySelector("input");
  const press = (keyCode: number) =>
    field?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode, bubbles: true }));
  // WebKit sends it after the composition has ended.
  press(229);
  expect(view.state.selection.main.eq(before)).toBe(true);
  press(13);
  expect(view.state.selection.main.eq(before)).toBe(false);
  view.destroy();
});
