import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

test("a switch stays still when the system asks for less motion", () => {
  const css = readFileSync(`${import.meta.dir}/../src/styles/base.css`, "utf8");
  const reduced = css.split("@media (prefers-reduced-motion: reduce) {")[1]?.split("{")[0];
  expect(reduced?.split(",").map((selector) => selector.trim())).toEqual([
    "*",
    "::before",
    "::after",
  ]);
  // Browsers drop a pseudo-element in such a list without a word.
  expect(css).not.toMatch(/:(?:is|where)\([^)]*::/);
});
