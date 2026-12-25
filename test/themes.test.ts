import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { builtInThemes } from "../src/themes";

const folder = `${import.meta.dir}/../public/themes`;
const read = (name: string) => {
  const css = readFileSync(`${folder}/${name}.css`, "utf8");
  return new Map(
    [...css.matchAll(/--md-([\w-]+): (#[0-9a-f]{6});/g)].map(([, key, color]) => [key, color]),
  );
};

function luminance(color: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const part = Number.parseInt(color.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, other: string): number {
  const [dim = 0, bright = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (bright + 0.05) / (dim + 0.05);
}

test("every theme file is offered, once, in its own colors", () => {
  const names = builtInThemes.map(({ name }) => name as string);
  expect(readdirSync(folder).sort()).toEqual(names.map((name) => `${name}.css`).sort());
  for (const { name, colors } of builtInThemes) {
    const css = read(name);
    for (const [key, color] of Object.entries(colors))
      expect(`${name} ${css.get(key)}`).toBe(`${name} ${color}`);
  }
});

test("every family has a light and a dark side", () => {
  const side = (dark: boolean) =>
    builtInThemes.filter((theme) => theme.dark === dark).map(({ title }) => title);
  expect(side(true)).toEqual(side(false));
  for (const { name, dark, colors } of builtInThemes) {
    expect(`${name} ${luminance(colors.paper) < 0.2}`).toBe(`${name} ${dark}`);
  }
});

test("every theme sets every color, and all of its text can be read", () => {
  const keys = [...read("markyn-light").keys()];
  const onPaper =
    "text heading muted accent-text link quote note tip important warning caution".split(" ");
  const failures: string[] = [];
  for (const { name } of builtInThemes) {
    const css = read(name);
    const color = (key: string) => {
      const value = css.get(key);
      if (!value) throw new Error(`${name} has no ${key}`);
      return value;
    };
    const check = (key: string, ground: string, least: number) => {
      const got = contrast(color(key), color(ground));
      if (got < least) failures.push(`${name}: ${key} on ${ground} is ${got.toFixed(2)}`);
    };
    for (const key of onPaper) check(key, "paper", 4.5);
    for (const key of keys.filter((key) => /^code-(?!paper)/.test(key ?? "")))
      check(key ?? "", "code-paper", 4.5);
    check("muted", "code-paper", 4.5);
    check("muted", "raised", 4.5);
    check("text", "raised", 4.5);
    check("text", "selection", 4.5);
    check("accent", "paper", 3);
    if (css.has("inline-code")) check("inline-code", "code-paper", 4.5);
    for (const key of keys) color(key ?? "");
  }
  expect(failures).toEqual([]);
});
