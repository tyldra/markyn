import { expect, test } from "bun:test";
import { describeUpdate, releasePage } from "../src/updates";

test("a download without a known size shows no percentage", () => {
  const state = { kind: "downloading", version: "0.2.0" } as const;
  expect(describeUpdate({ ...state, percent: null }, true)).toBe("Downloading version 0.2.0…");
  expect(describeUpdate({ ...state, percent: 0 }, true)).toBe("Downloading version 0.2.0, 0%");
});

test("a version leads only to Markyn's own pages", () => {
  expect(releasePage("0.2.0")).toBe("https://github.com/tyldra/markyn/releases/tag/v0.2.0");
  expect(releasePage("../../x")).toBe("https://github.com/tyldra/markyn/releases/tag/v..%2F..%2Fx");
});
