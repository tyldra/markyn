import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { defaultSettings, sizes } from "../src/config";
import { iconName, iconStyles } from "../src/icons";

const styles = ["styles", "ui"]
  .flatMap((folder) => readdirSync(`src/${folder}`).map((name) => `src/${folder}/${name}`))
  .map((path) => readFileSync(path, "utf8"))
  .join("\n");

test("every property the example styles name is one the app reads", () => {
  const example = readFileSync("examples/user.css", "utf8");
  const names = new Set(example.match(/--(?:md|ui)-[\w-]+/g));
  expect(names.size).toBeGreaterThan(20);
  for (const name of names) expect(styles).toContain(`var(${name}`);
});

test("the example styles change nothing until they are edited", () => {
  const example = readFileSync("examples/user.css", "utf8");
  expect(example.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s/g, "")).toBe(":root{}");
  // Without its marks, each line is a whole declaration.
  for (const [line] of example.matchAll(/^.*--(?:md|ui)-.*$/gm)) {
    expect(line).toMatch(/^ {2}\/\* --(?:md|ui)-[\w-]+: [^;]+; \*\/$/);
  }
});

test("icons are named like their commands, and only plain names reach the style sheet", () => {
  expect(iconName("table.alignLeft")).toBe("table-align-left");
  expect(iconName("paragraph.bulletList")).toBe("insert-bullet-list");
  const css = iconStyles(["find", 'x"] {} body'], "markyn://localhost/config/icons", 3);
  expect(css).toContain('url("markyn://localhost/config/icons/find.svg?3")');
  expect(css).not.toContain("body");
});

test("the example theme sets only properties the app reads, and every color", () => {
  const theme = readFileSync("examples/themes/blueprint.css", "utf8");
  const own = readFileSync("public/themes/markyn-dark.css", "utf8");
  const names = (css: string) =>
    css.match(/^ {2}--[\w-]+(?=:)/gm)?.map((name) => name.trim()) ?? [];
  for (const name of names(theme))
    if (!name.includes("code-")) expect(styles).toContain(`var(${name}`);
  expect(names(theme)).toEqual(expect.arrayContaining(names(own)));
});

test("sizes are left to the theme until they are changed", () => {
  expect(new Set(Object.values(sizes(defaultSettings)))).toEqual(new Set([null]));
  const changed = sizes({ ...defaultSettings, corners: 0, pageFit: "fixed", pageWidth: 900 });
  expect(changed["--md-corners"]).toBe("0");
  expect(changed["--md-width"]).toBe("900px");
  expect(changed["--page-width"]).toBe("900px");
  expect(sizes({ ...defaultSettings, pageFit: "full" })["--page-width"]).toBe("100%");
  expect(sizes({ ...defaultSettings, fontSize: 20 })["--page-size"]).toBe("20px");
});
