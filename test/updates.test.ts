import { expect, test } from "bun:test";
import { isNewer, readRelease } from "../src/updates.svelte";

test("versions compare by number, and a finished one comes after its previews", () => {
  expect(isNewer("v0.10.0", "0.9.9")).toBe(true);
  expect(isNewer("1.0", "1.0.0")).toBe(false);
  expect(isNewer("0.1.0", "0.2.0")).toBe(false);
  expect(isNewer("1.0.0", "1.0.0-beta.1")).toBe(true);
  expect(isNewer("1.0.0-beta.1", "1.0.0")).toBe(false);
});

test("a release leads only to Markyn's own page", () => {
  const page = "https://github.com/tyldra/markyn/releases/tag/v0.2.0";
  expect(readRelease({ tag_name: "v0.2.0", html_url: page }, "0.1.0")).toEqual({
    kind: "available",
    version: "0.2.0",
    url: page,
  });
  const other = readRelease({ tag_name: "v0.2.0", html_url: "https://example.com/" }, "0.1.0");
  expect(other).toMatchObject({ url: "https://github.com/tyldra/markyn/releases" });
  expect(readRelease({ tag_name: "v0.1.0" }, "0.1.0")).toEqual({ kind: "current" });
  expect(readRelease(null, "0.1.0").kind).toBe("failed");
});
