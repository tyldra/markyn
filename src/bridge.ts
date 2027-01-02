import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Config, Settings } from "./config";
import type { UpdateState } from "./updates";

export interface OpenedDocument {
  readonly text: string;
  readonly name: string;
  /** The file's folder with forward slashes; null until the document is saved. */
  readonly dir: string | null;
}

export interface Start {
  readonly document: OpenedDocument;
  readonly config: Config;
  readonly platform: "macos" | "windows" | "linux";
  /** Where the page loads local media and theme files from. */
  readonly mediaBase: string;
  /** The window was opened on a folder. */
  readonly folder: boolean;
  readonly version: string;
  readonly update: UpdateState;
  /** There is a new version no window has told of yet. */
  readonly updateFound: boolean;
  /** The version before this one, the first time this one runs. */
  readonly replaced: string | null;
  /** Whether this copy replaces itself, and else the package manager that does. */
  readonly updatesItself: boolean;
  readonly manager: string | null;
  readonly smoke: boolean;
}

export interface FolderEntry {
  readonly name: string;
  /** Relative to the window's folder, with forward slashes. */
  readonly path: string;
  readonly folder: boolean;
}

export interface Listing {
  readonly root: string;
  readonly current: string | null;
  readonly entries: readonly FolderEntry[];
}

/** Where a document's file is after it was renamed or moved. */
export type Place = Pick<OpenedDocument, "name" | "dir">;

/** What uninstalling removes. */
export interface UninstallPlan {
  readonly program: {
    readonly kind: "app" | "installer" | "manager" | "other";
    readonly path: string;
    /** The package manager that removes it. */
    readonly manager: string | null;
  };
  readonly folder: string;
  /** What the system keeps for the app. */
  readonly kept: string;
}

export type SaveResult =
  | { readonly kind: "saved"; readonly document: OpenedDocument }
  | { readonly kind: "conflict" }
  /** Only for an automatic save: the file is gone. */
  | { readonly kind: "missing" }
  | { readonly kind: "cancelled" };

export interface RecentItem {
  readonly path: string;
  readonly name: string;
  /** The folder it is in. */
  readonly place: string;
  readonly folder: boolean;
}

export interface SaveOptions {
  readonly as: boolean;
  readonly overwrite: boolean;
  readonly auto: boolean;
}

/** Everything the page asks of the desktop app. */
export interface Host {
  start(): Promise<Start>;
  /** Shows the window, the first time, and gives what is behind the page its color. */
  pageReady(paper: readonly number[]): Promise<void>;
  newWindow(): Promise<void>;
  /** False when nothing was opened. */
  open(): Promise<boolean>;
  listRecent(): Promise<RecentItem[]>;
  openRecent(path: string): Promise<boolean>;
  clearRecent(): Promise<void>;
  openLink(href: string): Promise<void>;
  save(text: string, options: SaveOptions): Promise<SaveResult>;
  /** Every window with changes saves them. */
  saveAll(): Promise<void>;
  /** Opens a copy of the text, written beside the file. */
  duplicate(text: string): Promise<boolean>;
  rename(name: string): Promise<Place>;
  /** Null when the user cancels. */
  moveTo(): Promise<Place | null>;
  /** False when the user cancels. */
  moveToTrash(): Promise<boolean>;
  reveal(): Promise<void>;
  /** The window stays, so quitting ends here. */
  keepOpen(): Promise<void>;
  uninstallPlan(): Promise<UninstallPlan>;
  uninstall(): Promise<void>;
  /** The answer comes to onUpdate, in every window. */
  checkForUpdate(): Promise<void>;
  /** Gets the new version and restarts into it. */
  installUpdate(): Promise<void>;
  /** With automatic updates it then goes in when the app quits. */
  postponeUpdate(): Promise<void>;
  cancelUpdate(): Promise<void>;
  /** Says nothing more about this version. */
  skipUpdate(version: string): Promise<void>;
  reload(): Promise<OpenedDocument>;
  confirmClose(): Promise<"save" | "discard" | "cancel">;
  close(): Promise<void>;
  /** The revision of the customization that has the change. */
  updateSettings(patch: Partial<Settings>): Promise<number>;
  /** Null for a command brings back its own key. */
  updateKeymap(patch: Readonly<Record<string, string | null>>): Promise<void>;
  openConfigFolder(): Promise<void>;
  /** The names of the installed font families. */
  listFonts(): Promise<string[]>;
  /** Null when the window has no folder yet. */
  listFolder(path: string): Promise<Listing | null>;
  findFiles(): Promise<string[]>;
  createFile(path: string): Promise<string>;
  /** Null when another window already shows the file. */
  openFile(path: string): Promise<OpenedDocument | null>;
  openFolder(): Promise<boolean>;
  /** Saves a picture beside the document and returns the path to link. */
  addImage(name: string, data: ArrayBuffer): Promise<string>;
  pickImages(): Promise<string[]>;
  exportHTML(html: string): Promise<boolean>;
  /** Takes Markdown, or HTML for formats that hold pictures. Missing when Pandoc is not installed. */
  exportDocument(format: string, text: string): Promise<"saved" | "cancelled" | "missing">;
  print(): Promise<void>;
  smokeReport(report: unknown): Promise<void>;
  onCommand(run: (id: string) => void): void;
  onConfig(apply: (config: Config) => void): void;
  onFileChanged(changed: () => void): void;
  onUpdate(apply: (state: UpdateState) => void): void;
  /** The hourly look found a version the user has not heard of; only one window is told. */
  onUpdateFound(tell: () => void): void;
  onCloseRequested(ask: () => void): void;
}

const desktop: Host = {
  start: () => invoke("start"),
  pageReady: (paper) => invoke("page_ready", { paper }),
  newWindow: () => invoke("new_window"),
  open: () => invoke("open"),
  listRecent: () => invoke("list_recent"),
  openRecent: (path) => invoke("open_recent", { path }),
  clearRecent: () => invoke("clear_recent"),
  openLink: (href) => invoke("open_link", { href }),
  save: (text, options) => invoke("save", { text, ...options }),
  saveAll: () => invoke("save_all"),
  duplicate: (text) => invoke("duplicate", { text }),
  rename: (name) => invoke("rename", { name }),
  moveTo: () => invoke("move_to"),
  moveToTrash: () => invoke("move_to_trash"),
  reveal: () => invoke("reveal"),
  keepOpen: () => invoke("keep_open"),
  uninstallPlan: () => invoke("uninstall_plan"),
  uninstall: () => invoke("uninstall"),
  checkForUpdate: () => invoke("check_for_update"),
  installUpdate: () => invoke("install_update"),
  postponeUpdate: () => invoke("postpone_update"),
  cancelUpdate: () => invoke("cancel_update"),
  skipUpdate: (version) => invoke("skip_update", { version }),
  reload: () => invoke("reload"),
  confirmClose: () => invoke("confirm_close"),
  close: () => getCurrentWindow().destroy(),
  updateSettings: (patch) => invoke("update_settings", { patch }),
  updateKeymap: (patch) => invoke("update_keymap", { patch }),
  openConfigFolder: () => invoke("open_config_folder"),
  listFonts: () => invoke("list_fonts"),
  listFolder: (path) => invoke("list_folder", { path }),
  findFiles: () => invoke("find_files"),
  createFile: (path) => invoke("create_file", { path }),
  openFile: (path) => invoke("open_file", { path }),
  openFolder: () => invoke("open_folder"),
  addImage: (name, data) =>
    invoke("add_image", new Uint8Array(data), { headers: { name: encodeURIComponent(name) } }),
  pickImages: () => invoke("pick_images"),
  exportHTML: (html) => invoke("export_html", { html }),
  exportDocument: (format, text) => invoke("export_document", { format, text }),
  print: () => invoke("print"),
  smokeReport: (report) => invoke("smoke_report", { report }),
  onCommand: (run) => subscribe<string>("command", run),
  onConfig: (apply) => subscribe<Config>("config", apply),
  onFileChanged: (changed) => subscribe<null>("file-changed", changed),
  onUpdate: (apply) => subscribe<UpdateState>("update", apply),
  onUpdateFound: (tell) => subscribe<null>("update-found", tell),
  onCloseRequested: (ask) => {
    getCurrentWindow()
      .onCloseRequested((event) => {
        event.preventDefault();
        ask();
      })
      .catch(reportError);
  },
};

function subscribe<T>(event: string, handle: (payload: T) => void): void {
  getCurrentWindow()
    .listen<T>(event, ({ payload }) => handle(payload))
    .catch(reportError);
}

/** `bun run dev` serves the page to a normal browser with the same data over HTTP. */
const browser: Host = {
  start: async () => (await fetch(`/__start${location.search}`)).json(),
  pageReady: async () => {},
  newWindow: async () => {},
  open: async () => false,
  listRecent: async () => [
    { path: "/n/Notes", name: "Notes", place: "~/Documents", folder: true },
    { path: "/n/Plan.md", name: "Project plan.md", place: "~/Documents/Garden", folder: false },
    { path: "/n/README.md", name: "README.md", place: "~/Projects/markyn", folder: false },
  ],
  openRecent: async () => false,
  clearRecent: async () => {},
  openLink: async (href) => {
    if (/^https?:/.test(href)) window.open(href, "_blank", "noopener");
  },
  save: async () => ({ kind: "cancelled" }),
  reload: async () =>
    ((await (await fetch(`/__start${location.search}`)).json()) as Start).document,
  saveAll: async () => {},
  duplicate: async () => false,
  rename: async (name) => ({ name, dir: "/n" }),
  moveTo: async () => null,
  moveToTrash: async () => false,
  reveal: async () => {},
  keepOpen: async () => {},
  uninstallPlan: async () => ({
    program: { kind: "app", path: "/Applications/Markyn.app", manager: null },
    folder: "/Users/you/Library/Application Support/Markyn",
    kept: "Caches, preferences and its place in the Dock",
  }),
  uninstall: async () => {},
  checkForUpdate: async () => {},
  installUpdate: async () => {},
  postponeUpdate: async () => {},
  cancelUpdate: async () => {},
  skipUpdate: async () => {},
  confirmClose: async () => "cancel",
  close: async () => {},
  updateSettings: async () => 0,
  updateKeymap: async () => {},
  openConfigFolder: async () => {},
  listFonts: async () => [
    "Avenir Next",
    "Courier New",
    "Georgia",
    "Helvetica",
    "Menlo",
    "Palatino",
  ],
  listFolder: async (path) => (await fetch(`/__list?path=${encodeURIComponent(path)}`)).json(),
  findFiles: async () => (await fetch("/__find")).json(),
  createFile: async (path) => path,
  openFile: async (path) => (await fetch(`/__open?path=${encodeURIComponent(path)}`)).json(),
  openFolder: async () => false,
  addImage: async (name) => `images/${name}`,
  pickImages: async () => ["images/day.svg"],
  exportHTML: async (html) => {
    open(URL.createObjectURL(new Blob([html], { type: "text/html" })));
    return true;
  },
  exportDocument: async () => "missing",
  print: async () => window.print(),
  smokeReport: async () => {},
  onCommand: () => {},
  onConfig: () => {},
  onFileChanged: () => {},
  onUpdate: () => {},
  onUpdateFound: () => {},
  onCloseRequested: () => {},
};

export const host: Host = isTauri() ? desktop : browser;
