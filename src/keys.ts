import commandList from "./commands.json";

export interface Command {
  readonly id: string;
  readonly title: string;
  readonly menu: string;
  readonly key: string;
}

export const commands: readonly Command[] = commandList;

/** Commands the web view already performs on its own keys. */
export const systemCommands = new Set(["edit.cut", "edit.copy", "edit.paste", "edit.selectAll"]);

const codes: Record<string, string> = {
  Minus: "-",
  Equal: "=",
  Slash: "/",
  Backslash: "\\",
  Comma: ",",
  Period: ".",
  Semicolon: ";",
  Quote: "'",
  Backquote: "`",
  BracketLeft: "[",
  BracketRight: "]",
};

interface Chord {
  readonly key: string;
  readonly meta: boolean;
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
}

/** Reads `Mod-Shift-p`; Mod is Command on a Mac and Control elsewhere. */
export function parseKey(text: string, mac: boolean): Chord | null {
  const parts = text.endsWith("-")
    ? [...text.slice(0, -1).split("-").filter(Boolean), "-"]
    : text.split("-");
  const key = parts.pop();
  if (!key) return null;
  const chord = { key: key.toLowerCase(), meta: false, ctrl: false, alt: false, shift: false };
  for (const part of parts) {
    if (part === "Mod") chord[mac ? "meta" : "ctrl"] = true;
    else if (part === "Cmd" || part === "Meta") chord.meta = true;
    else if (part === "Ctrl") chord.ctrl = true;
    else if (part === "Alt") chord.alt = true;
    else if (part === "Shift") chord.shift = true;
    else return null;
  }
  return chord;
}

type KeyPress = Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">;

export function matches(chord: Chord, event: KeyPress): boolean {
  if (event.metaKey !== chord.meta || event.ctrlKey !== chord.ctrl || event.altKey !== chord.alt) {
    return false;
  }
  // Some keyboards need Shift to type "/", so punctuation matches on the character alone.
  if (event.key === chord.key && !/^[a-z0-9]$/.test(chord.key)) return true;
  if (event.shiftKey !== chord.shift) return false;
  if (event.key.toLowerCase() === chord.key) return true;
  // Option and Shift change the character, so fall back to the physical key.
  const base = /^(?:Key|Digit)(.)$/.exec(event.code)?.[1]?.toLowerCase() ?? codes[event.code];
  return (chord.alt || chord.shift) && base === chord.key;
}

/** The key pressed, as keymap.json writes it. Null until there is more than a modifier. */
export function keyText(event: KeyPress, mac: boolean): string | null {
  // Option and Shift change the character, so letters come from the physical key then.
  const physical = /^(?:Key|Digit)(.)$/.exec(event.code)?.[1]?.toLowerCase() ?? codes[event.code];
  const typed = event.key.toLowerCase();
  const key =
    physical && (event.altKey || event.shiftKey || !/^[a-z]$/.test(typed)) ? physical : event.key;
  if (/^(?:Meta|Control|Alt|Shift|CapsLock|Dead|Process|Unidentified| )$/.test(key)) return null;
  const parts = [
    (mac ? event.metaKey : event.ctrlKey) && "Mod",
    mac ? event.ctrlKey && "Ctrl" : event.metaKey && "Meta",
    event.altKey && "Alt",
    event.shiftKey && "Shift",
    key.length === 1 ? key.toLowerCase() : key,
  ];
  return parts.filter(Boolean).join("-");
}

/**
 * Whether a key belongs to an input method, as Enter does when it accepts a word. WebKit ends the
 * composition before it sends that key, which then only has this code to tell it by.
 */
export function isComposing(event: Pick<KeyboardEvent, "isComposing" | "keyCode">): boolean {
  return event.isComposing || event.keyCode === 229;
}

/** Whether a key would still leave every character free to be typed. */
export function isFreeToUse(key: string): boolean {
  return /^(?:(?:Alt|Shift)-)*F\d{1,2}$/.test(key) || /(?:^|-)(?:Mod|Ctrl|Meta)-/.test(key);
}

export function sameKey(one: string, other: string, mac: boolean): boolean {
  const [a, b] = [parseKey(one, mac), parseKey(other, mac)];
  return a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b);
}

/** `⌘⇧P` on a Mac, `Ctrl+Shift+P` elsewhere. */
export function displayKey(text: string, mac: boolean): string {
  const chord = parseKey(text, mac);
  if (!chord) return "";
  const key =
    chord.key.length === 1
      ? chord.key.toUpperCase()
      : chord.key[0]?.toUpperCase() + chord.key.slice(1);
  if (mac) {
    return `${chord.ctrl ? "⌃" : ""}${chord.alt ? "⌥" : ""}${chord.shift ? "⇧" : ""}${chord.meta ? "⌘" : ""}${key}`;
  }
  return [
    chord.ctrl && "Ctrl",
    chord.meta && "Win",
    chord.alt && "Alt",
    chord.shift && "Shift",
    key,
  ]
    .filter(Boolean)
    .join("+");
}
