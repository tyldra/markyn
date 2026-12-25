import { expect, test } from "bun:test";
import { describeUpdate, releasePage } from "../src/updates";

test("a copy a package manager owns is told its command, not offered a download", () => {
  const version = "0.2.0";
  const say = (itself: boolean, command: string | null) =>
    describeUpdate({ kind: "available", version, itself, command }, true);
  expect(say(true, null)).toBe("Version 0.2.0 is out.");
  expect(say(false, "brew upgrade")).toEndWith("your package manager:");
  expect(say(false, null)).toContain("page");
});

test("a download without a known size shows no percentage", () => {
  const state = { kind: "downloading", version: "0.2.0" } as const;
  expect(describeUpdate({ ...state, percent: null }, true)).toBe("Downloading version 0.2.0…");
  expect(describeUpdate({ ...state, percent: 0 }, true)).toBe("Downloading version 0.2.0, 0%");
});

test("a version leads only to Markyn's own pages", () => {
  expect(releasePage("0.2.0")).toBe("https://github.com/tyldra/markyn/releases/tag/v0.2.0");
  expect(releasePage("../../x")).toBe("https://github.com/tyldra/markyn/releases/tag/v..%2F..%2Fx");
});
