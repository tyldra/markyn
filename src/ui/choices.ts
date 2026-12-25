import type { Session } from "../session.svelte";
import { builtInThemes } from "../themes";

export const appearances = [
  { value: "system", title: "Auto" },
  { value: "light", title: "Light" },
  { value: "dark", title: "Dark" },
] as const;

export const pageFits = [
  { value: "auto", title: "Auto" },
  { value: "fixed", title: "Fixed" },
  { value: "full", title: "Full" },
] as const;

export const symbols = [
  { value: "cursor", title: "Near the cursor" },
  { value: "line", title: "Whole line" },
] as const;

/** The themes for one side, then the user's own, whose colors are known only once chosen. */
export function themesFor(session: Session, dark: boolean) {
  return [
    ...builtInThemes.filter((theme) => theme.dark === dark),
    ...session.config.userThemes.map((name) => ({ name, title: name, colors: null })),
  ];
}
