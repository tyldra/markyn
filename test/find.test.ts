import { describe, expect, test } from "bun:test";
import { SearchQuery } from "@codemirror/search";
import { EditorState } from "@codemirror/state";
import { describeMatches, findMatches } from "../src/find";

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
