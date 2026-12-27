import { builtInThemes } from "./themes";

/** settings.json. Every key is optional in the file; Rust fills in the defaults. */
export interface Settings {
  readonly appearance: "system" | "light" | "dark";
  readonly lightTheme: string;
  readonly darkTheme: string;
  readonly fontFamily: string | null;
  /** Null follows the text. */
  readonly headingFontFamily: string | null;
  readonly codeFontFamily: string | null;
  /** Pixels. Null is the theme's, which grows with the window. */
  readonly fontSize: number | null;
  readonly lineHeight: number;
  /** Auto grows with the window, full fills it, and fixed takes pageWidth. */
  readonly pageFit: "auto" | "fixed" | "full";
  readonly pageWidth: number;
  /** Pixels, for the lines between and around things. 1 leaves it to the theme. */
  readonly lineThickness: number;
  /** Percent: 0 is square. 100 leaves it to the theme, as it does for icons. */
  readonly corners: number;
  readonly iconThickness: number;
  readonly showSymbols: "cursor" | "line";
  readonly lineNumbers: boolean;
  readonly spellcheck: boolean;
  /** Saves a document that has a file shortly after each change. */
  readonly autosave: boolean;
  readonly tabSize: number;
  readonly remoteImages: boolean;
  /** Folders also show .txt files. */
  readonly textFiles: boolean;
  readonly checkForUpdates: boolean;
  /** Gets a newer version by itself, which goes in when the app quits. */
  readonly updateAutomatically: boolean;
  /** Where added pictures go, relative to the document. */
  readonly imageFolder: string;
}

/** What the app sends after reading the customization folder. */
export interface Config {
  readonly settings: Settings;
  /** Names of the user's own themes, from themes/*.css. */
  readonly userThemes: readonly string[];
  /** Names of the user's own icons, from icons/*.svg. */
  readonly iconFiles: readonly string[];
  readonly hasUserCSS: boolean;
  /** Command id to key, for the keys the user changed. */
  readonly keymap: Readonly<Record<string, string>>;
  /** Grows on every change, so changed style sheets are fetched again. */
  readonly revision: number;
  readonly problems: readonly string[];
}

/** The custom properties of the sizes the user chose; null, the default, leaves one to the theme. */
export function sizes(settings: Settings): Readonly<Record<string, string | null>> {
  const { fontSize, lineHeight, pageFit, pageWidth, lineThickness, corners, iconThickness } =
    settings;
  const size = fontSize === null ? null : `${fontSize}px`;
  const width = pageFit === "fixed" ? `${pageWidth}px` : null;
  return {
    "--md-size": size,
    "--page-size": size,
    "--page-number-size": size && "var(--md-number-size)",
    "--md-leading": lineHeight === defaultSettings.lineHeight ? null : String(lineHeight),
    "--md-width": width,
    "--page-width": pageFit === "full" ? "100%" : width,
    "--md-line-width": lineThickness === 1 ? null : `${lineThickness}px`,
    "--md-corners": corners === 100 ? null : String(corners / 100),
    "--md-icon-weight": iconThickness === 100 ? null : String(iconThickness / 100),
  };
}

export function themeURL(name: string, config: Config, mediaBase: string): string {
  if (config.userThemes.includes(name)) {
    return `${mediaBase}/config/themes/${encodeURIComponent(name)}.css?${config.revision}`;
  }
  const known = builtInThemes.some((theme) => theme.name === name);
  return `themes/${known ? name : "markyn-light"}.css`;
}

export const defaultSettings: Settings = {
  appearance: "system",
  lightTheme: "markyn-light",
  darkTheme: "markyn-dark",
  fontFamily: null,
  headingFontFamily: null,
  codeFontFamily: null,
  fontSize: null,
  lineHeight: 1.65,
  pageFit: "auto",
  pageWidth: 740,
  lineThickness: 1,
  corners: 100,
  iconThickness: 100,
  showSymbols: "cursor",
  lineNumbers: false,
  spellcheck: true,
  autosave: false,
  tabSize: 4,
  remoteImages: true,
  textFiles: false,
  checkForUpdates: true,
  updateAutomatically: true,
  imageFolder: "assets",
};
