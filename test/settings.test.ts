import { expect, test } from "bun:test";
import { commands, isFreeToUse, keyText, matches, parseKey, sameKey } from "../src/keys";

const press = (key: string, code: string, modifiers = "") => ({
  key,
  code,
  metaKey: modifiers.includes("m"),
  ctrlKey: modifiers.includes("c"),
  altKey: modifiers.includes("a"),
  shiftKey: modifiers.includes("s"),
});

test("a recorded key is written as keymap.json has it, and answers to the same press", () => {
  const cases = [
    [press("b", "KeyB", "m"), "Mod-b"],
    [press("P", "KeyP", "ms"), "Mod-Shift-p"],
    [press("œ", "KeyQ", "ma"), "Mod-Alt-q"],
    [press("–", "Minus", "ma"), "Mod-Alt--"],
    [press("?", "Slash", "ms"), "Mod-Shift-/"],
    [press("`", "Backquote", "c"), "Ctrl-`"],
    [press("F8", "F8"), "F8"],
    [press("ArrowUp", "ArrowUp", "ma"), "Mod-Alt-ArrowUp"],
  ] as const;
  for (const [event, text] of cases) {
    expect(keyText(event, true)).toBe(text);
    const chord = parseKey(text, true);
    expect(chord && matches(chord, event)).toBe(true);
  }
  expect(keyText(press("b", "KeyB", "c"), false)).toBe("Mod-b");
  expect(keyText(press("Shift", "ShiftLeft", "ms"), true)).toBeNull();
});

test("a key that types a character is not taken", () => {
  for (const key of ["a", "Shift-a", "Alt-a", "Enter"]) expect(isFreeToUse(key)).toBe(false);
  for (const key of ["Mod-a", "Ctrl-Shift-a", "F6", "Shift-F6"])
    expect(isFreeToUse(key)).toBe(true);
  expect(sameKey("Mod-Shift-p", "Shift-Mod-P", true)).toBe(true);
  expect(sameKey("", "", true)).toBe(false);
});

test("no two commands share a key", () => {
  const keys = commands.map(({ key }) => key).filter(Boolean);
  expect(new Set(keys).size).toBe(keys.length);
});
