import { expect, test } from "bun:test";
import { describeUpdate, isNewer, releasePage } from "../src/updates";

test("a download without a known size shows no percentage", () => {
  const state = { kind: "downloading", version: "0.2.0" } as const;
  expect(describeUpdate({ ...state, percent: null }, true)).toBe("Downloading version 0.2.0…");
  expect(describeUpdate({ ...state, percent: 0 }, true)).toBe("Downloading version 0.2.0, 0%");
});

test("versions compare part by part", () => {
  expect(isNewer("1.10.0", "1.9.2")).toBe(true);
  expect(isNewer("1.2.0", "1.2.0")).toBe(false);
  expect(isNewer("1.1.0", "1.2.0")).toBe(false);
});

test("a version leads only to Markyn's own pages", () => {
  expect(releasePage("0.2.0")).toBe("https://github.com/tyldra/markyn/releases/tag/v0.2.0");
  expect(releasePage("../../x")).toBe("https://github.com/tyldra/markyn/releases/tag/v..%2F..%2Fx");
});
