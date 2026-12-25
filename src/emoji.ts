import names from "markdown-it-emoji/lib/data/full.mjs";

export const emojiNames: readonly string[] = Object.keys(names);

/** The emoji GitHub shows for a name such as `rocket`. */
export function emoji(name: string): string | undefined {
  return Object.hasOwn(names, name) ? names[name] : undefined;
}
