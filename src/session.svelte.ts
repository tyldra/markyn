import { flushSync, tick, untrack } from "svelte";
import {
  host,
  type OpenedDocument,
  type Place,
  type RecentItem,
  type SaveOptions,
  type Start,
  type UninstallPlan,
} from "./bridge";
import { type Config, defaultSettings, type Settings, sizes, themeURL } from "./config";
import { Editor } from "./editor";
import type { Page } from "./export";
import { FileTree } from "./files.svelte";
import { fontStack, measureFonts } from "./fonts";
import { edits } from "./format";
import type { Heading } from "./headings";
import { iconStyles } from "./icons";
import { imageMarkdown, pictureName, picturesIn, tooLarge, webPictureIn } from "./images";
import { commands, isComposing, matches, parseKey, systemCommands } from "./keys";
import { activeTable } from "./preview/table";
import { isNewer, type News, type UpdateState } from "./updates";
import { relativePath } from "./urls";

export type Panel = "palette" | "files" | "recent" | "look" | "settings" | "rename" | null;
export type SettingsSection = "appearance" | "editing" | "files" | "shortcuts" | "styles" | "about";
export type SidebarView = "files" | "outline";

/** The formats of the Export menu. */
const exports: Readonly<Record<string, string>> = {
  "file.exportPdf": "pdf",
  "file.exportHtml": "html",
  "file.exportPlain": "plain",
  "file.exportDocx": "docx",
  "file.exportOdt": "odt",
  "file.exportRtf": "rtf",
  "file.exportEpub": "epub",
  "file.exportLatex": "latex",
  "file.exportRst": "rst",
  "file.exportMediawiki": "mediawiki",
  "file.exportTextile": "textile",
};

/** These hold their pictures, so they are made from the drawn page. convert.rs has the same list. */
const drawnFormats: ReadonlySet<string> = new Set(["docx", "odt", "rtf", "epub"]);

/** Milliseconds without a key after which someone has stopped typing. */
const typingPause = 3000;

export interface Notice {
  readonly text: string;
  readonly actions: readonly { readonly title: string; run(): void }[];
  /** The button that only closes it; "Dismiss" unless named. */
  readonly close?: string;
}

/** One window: its document, its editor and what the interface around it shows. */
export class Session {
  readonly mac: boolean;
  readonly version: string;
  config: Config = $state.raw() as Config;
  document: OpenedDocument = $state.raw() as OpenedDocument;
  dirty = $state(false);
  source = $state(false);
  focus = $state(false);
  typewriter = $state(false);
  sidebar: SidebarView | null = $state(null);
  fontNames: readonly string[] = $state.raw([]);
  readonly files = new FileTree();
  /** Every file of the folder, for opening one by name. */
  fileNames: readonly string[] = $state.raw([]);
  /** What was opened last, read when it is about to be shown. */
  recent: readonly RecentItem[] = $state.raw([]);
  panel: Panel = $state(null);
  /** The page of the settings that is open, or opens next. */
  settingsSection: SettingsSection = $state("appearance");
  update: UpdateState = $state.raw({ kind: "idle" });
  /** Whether this window offers the new version. */
  offer = $state(false);
  /** What is new, the first time this version runs. It comes before an offer. */
  news: News | null = $state.raw(null);
  notice: Notice | null = $state.raw(null);
  headings: readonly Heading[] = $state.raw([]);
  topPosition = $state(0);
  words = $state(0);
  lines = $state(1);
  dark = $state(false);
  /** Grows each time the look has changed, for what measures it. */
  looks = $state(0);
  /** While a new shortcut is awaited, takes each key press, or the command whose menu key it was. */
  recorder: ((press: KeyboardEvent | string) => void) | null = null;

  /** When a key was last pressed. */
  #lastKey = 0;
  readonly #start: Start;
  readonly #darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  #editor: Editor | null = null;
  #contentTimer: ReturnType<typeof setTimeout> | undefined;
  #settingsTimer: ReturnType<typeof setTimeout> | undefined;
  #unsent: Partial<Settings> = {};
  /** Changes being written, and the revision that has the last one written. */
  #writing = 0;
  #written = 0;
  #saving = false;
  #autosaveTimer: ReturnType<typeof setTimeout> | undefined;
  #autosaving: Promise<boolean> | null = null;
  /** After a save that needs the user, until one succeeds. */
  #autosavePaused = false;
  /** The app has moved on to another text than the editor shows, so nothing may be saved. */
  #switching = false;
  #lastSidebar: SidebarView = "outline";
  /** The last export, for doing it again. */
  #lastExport: string | null = null;

  constructor(start: Start) {
    this.#start = start;
    this.mac = start.platform === "macos";
    this.version = start.version;
    this.update = start.update;
    this.config = start.config;
    this.document = start.document;
    document.documentElement.dataset.platform = start.platform;
    this.#showLook(this.#prefersDark());
    this.#applyLook();
    this.#darkQuery.addEventListener("change", () => this.#applyLook());
  }

  readonly keymap = $derived.by(() => {
    const entries: { id: string; key: string }[] = [];
    for (const { id, key } of commands) {
      if (!systemCommands.has(id)) entries.push({ id, key: this.keyFor(id, key) });
    }
    return entries.flatMap(({ id, key }) => {
      const chord = key ? parseKey(key, this.mac) : null;
      return chord ? [{ id, chord }] : [];
    });
  });

  get updatesItself(): boolean {
    return this.#start.updatesItself;
  }

  /** The package manager that updates this copy, if one does. */
  get manager(): string | null {
    return this.#start.manager;
  }

  /** The page that stands in place of the document, if any. */
  get page(): "settings" | null {
    return this.panel === "settings" ? this.panel : null;
  }

  /** A dialog is open over the window and has the keyboard. */
  get covered(): boolean {
    return ["palette", "files", "recent", "rename"].includes(this.panel ?? "");
  }

  keyFor(id: string, fallback: string): string {
    return this.config.keymap[id] ?? fallback;
  }

  /**
   * Creates the editor in its element; returns the cleanup for the attachment. Untracked, as an
   * attachment runs again when state it read changes, which would drop what was typed.
   */
  attach(parent: HTMLElement): () => void {
    return untrack(() => this.#attach(parent));
  }

  #attach(parent: HTMLElement): () => void {
    const editor = new Editor(
      parent,
      this.#start.document,
      this.config.settings,
      this.#start.mediaBase,
      {
        dirty: (dirty) => {
          this.dirty = dirty;
        },
        content: () => this.#contentChanged(),
        scrolled: (position) => {
          this.topPosition = position;
        },
        run: (id) => this.run(id),
        linkTargets: () => this.#linkTargets(),
        openLink: (href) => this.#report(host.openLink(href), "Could not open the link"),
      },
    );
    this.#editor = editor;
    editor.view.focus();
    this.#readContent();
    this.#showProblems();
    // The sidebar stays closed until it is asked for; then it starts with the files.
    if (this.#start.folder) this.#lastSidebar = "files";
    this.#acceptPictures(parent, editor);
    window.addEventListener("focus", () => this.#refreshFiles());
    window.addEventListener("blur", () => this.#autosave());
    host.onCommand((id) => (this.recorder ? this.recorder(id) : this.run(id)));
    host.onConfig((config) => this.#configChanged(config));
    host.onFileChanged(() => this.#fileChanged());
    host.onUpdate((state) => {
      this.update = state;
    });
    host.onUpdateFound(() => this.#offerUpdate());
    if (this.#start.updateFound) this.offer = true;
    this.#report(this.#tellNews(), "Could not show what is new");
    host.onCloseRequested(() => this.#report(this.#close(), "Could not close the window"));
    const opened = this.#start.folder ? this.#openReadme() : Promise.resolve();
    this.#report(opened, "Could not open the file");
    if (this.#start.smoke) {
      this.#report(
        opened.then(async () =>
          host.smokeReport(await (await import("./smoke")).check(this, editor)),
        ),
        "Smoke check failed",
      );
    }
    return () => editor.view.destroy();
  }

  /** After an update, however it went in, one window says once what it brought. */
  async #tellNews(): Promise<void> {
    const from = this.#start.replaced;
    if (from === null || !isNewer(this.version, from)) return;
    const [{ releaseNotes }, { default: changelog }] = await Promise.all([
      import("./changelog"),
      import("../CHANGELOG.md?raw"),
    ]);
    this.news = { from, notes: releaseNotes(changelog, this.version) };
  }

  closeNews(): void {
    this.news = null;
    this.#focusText();
  }

  /** A command must not change a document that a page or the offer of an update covers. */
  #canRun(id: string): boolean {
    return (this.page === null && !this.offer && !this.news) || /^(?:app|file)\./.test(id);
  }

  run(id: string): void {
    const editor = this.#editor;
    if (!editor || !this.#canRun(id)) return;
    const edit = edits[id];
    const cell = activeTable();
    if (id.startsWith("table.")) {
      cell?.run(id);
      return;
    }
    if (edit) {
      // Properties hold plain text.
      const inProperties = document.activeElement?.closest(".md-properties");
      if (inProperties && /^(?:format|paragraph)\./.test(id)) return;
      if (cell?.format(id)) return;
      edit(editor.view);
      // The find bar keeps the keyboard while it steps through matches.
      if (!id.startsWith("edit.find") && !activeTable()) editor.view.focus();
      return;
    }
    if (id.startsWith("file.recent:")) {
      this.openRecent(id.slice("file.recent:".length));
      return;
    }
    if (id in exports) {
      this.#lastExport = id;
      this.#report(this.#export(exports[id] ?? ""), "Could not export");
      return;
    }
    switch (id) {
      case "file.new":
        this.#report(host.newWindow(), "Could not open a window");
        return;
      case "file.open":
        this.#report(this.#openElsewhere(host.open()), "Could not open the file");
        return;
      case "file.openRecent":
        this.#report(this.#showRecent(), "Could not read the recent files");
        return;
      case "file.openFolder":
        this.#report(this.#openFolder(), "Could not open the folder");
        return;
      case "file.quickOpen":
        this.#report(this.#openQuickly(), "Could not read the folder");
        return;
      case "file.clearRecent":
        this.clearRecent();
        return;
      case "file.exportAgain":
        if (this.#lastExport) this.run(this.#lastExport);
        else this.notice = { text: "Nothing was exported from this window yet.", actions: [] };
        return;
      case "file.print":
        this.#report(this.#print(), "Could not print");
        return;
      case "file.saveAll":
        this.#report(host.saveAll(), "Could not save");
        return;
      case "file.saveChanges":
        if (this.dirty) this.#report(this.save(), "Could not save");
        return;
      case "file.duplicate":
        this.#withFile(() => host.duplicate(editor.text), "Could not duplicate the file");
        return;
      case "file.rename":
        this.#withFile(async () => this.toggle("rename"), "Could not rename the file");
        return;
      case "file.moveTo":
        this.#withFile(() => this.#moveTo(), "Could not move the file");
        return;
      case "file.reveal":
        this.#withFile(() => host.reveal(), "Could not show the file");
        return;
      case "file.trash":
        this.#withFile(() => this.#moveToTrash(), "Could not move the file to the Trash");
        return;
      case "format.image":
        this.#report(this.#pickImages(), "Could not add the picture");
        return;
      case "file.save":
        this.#report(this.save(), "Could not save");
        return;
      case "file.saveAs":
        this.#report(this.save({ as: true }), "Could not save");
        return;
      case "file.revert":
        this.#report(this.#reload(), "Could not read the file");
        return;
      case "file.close":
        this.#report(this.#close(), "Could not close the window");
        return;
      case "app.settings":
        this.toggle("settings");
        return;
      case "app.checkUpdates":
        this.settingsSection = "about";
        this.panel = "settings";
        this.#report(host.checkForUpdate(), "Could not check for updates");
        return;
      case "app.look":
        this.toggle("look");
        return;
      case "app.palette":
        this.toggle("palette");
        return;
      case "app.configFolder":
        this.#report(host.openConfigFolder(), "Could not open the folder");
        return;
      case "view.toggleSource":
        this.source = !this.source;
        editor.setModes({ source: this.source });
        return;
      case "view.toggleFocus":
        this.focus = !this.focus;
        editor.setModes({ focus: this.focus });
        return;
      case "view.toggleTypewriter":
        this.typewriter = !this.typewriter;
        editor.setModes({ typewriter: this.typewriter });
        return;
      case "view.toggleFiles":
        this.showSidebar(this.sidebar === "files" ? null : "files");
        return;
      case "view.toggleOutline":
        this.showSidebar(this.sidebar === "outline" ? null : "outline");
        return;
    }
  }

  /** A folder opens at its README, as it does on GitHub, or else shows its files to choose from. */
  async #openReadme(): Promise<void> {
    const listing = await host.listFolder("");
    const readme = listing?.entries.find(
      ({ name, folder }) => !folder && /^readme\.(?:md|markdown|mdx)$/i.test(name),
    );
    if (readme) await this.#openFile(readme.path);
    else this.showSidebar("files");
  }

  async loadRecent(): Promise<void> {
    this.recent = await host.listRecent();
  }

  async #showRecent(): Promise<void> {
    if (this.panel === "recent") {
      this.closePanel();
      return;
    }
    await this.loadRecent();
    this.panel = "recent";
  }

  openRecent(path: string): void {
    this.#report(this.#openElsewhere(host.openRecent(path)), "Could not open it");
  }

  /** Opens a page of Markyn's own in the browser. */
  openLink(url: string): void {
    this.#report(host.openLink(url), "Could not open the page");
  }

  /** Null when it could not be read, which a message then says. */
  async uninstallPlan(): Promise<UninstallPlan | null> {
    const plan = host.uninstallPlan();
    this.#report(plan, "Could not list what would be removed");
    return plan.catch(() => null);
  }

  /** Every window asks about unsaved changes first, and keeping one open stops it. */
  uninstall(): void {
    this.closePanel();
    this.#report(host.uninstall(), "Could not uninstall");
  }

  installUpdate(): void {
    this.#report(host.installUpdate(), "Could not update Markyn");
  }

  /** Closes the offer. A download nobody waits for any more goes on in the background. */
  postponeUpdate(): void {
    this.#closeOffer();
    this.#report(host.postponeUpdate(), "Could not put the update off");
  }

  cancelUpdate(): void {
    this.#report(host.cancelUpdate(), "Could not stop the download");
  }

  skipUpdate(version: string): void {
    this.#closeOffer();
    this.#report(host.skipUpdate(version), "Could not skip the version");
  }

  #closeOffer(): void {
    this.offer = false;
    this.#focusText();
  }

  /** Once what covered the text is gone, as it cannot be focused before. */
  #focusText(): void {
    void tick().then(() => {
      if (this.panel === null && !this.offer) this.#editor?.view.focus();
    });
  }

  /** Waits for a pause in the typing, so that no key meant for the text answers the offer. */
  #offerUpdate(): void {
    const quiet = Date.now() - this.#lastKey;
    if (quiet >= typingPause) this.offer = true;
    else setTimeout(() => this.#offerUpdate(), typingPause - quiet);
  }

  clearRecent(): void {
    this.recent = [];
    const clear = async () => {
      await host.clearRecent();
      this.notice = { text: "The recent files are cleared.", actions: [] };
    };
    this.#report(clear(), "Could not clear the recent files");
  }

  /** What opens gets a window of its own, so one that holds nothing goes away. */
  async #openElsewhere(opening: Promise<boolean>): Promise<void> {
    if (!(await opening) || this.document.dir !== null || this.#editor?.text !== "") return;
    if ((await host.listFolder("")) === null) await host.close();
  }

  async #linkTargets(): Promise<readonly string[]> {
    const names = await host.findFiles();
    const listing = await host.listFolder("");
    const from = listing?.current;
    if (!from) return [];
    return names.filter((name) => name !== from).map((name) => relativePath(from, name));
  }

  showSidebar(view: SidebarView | null): void {
    this.sidebar = view;
    if (view) this.#lastSidebar = view;
    this.#refreshFiles();
  }

  toggleSidebar(): void {
    this.showSidebar(this.sidebar ? null : this.#lastSidebar);
  }

  openFile(path: string): void {
    this.#report(this.#openFile(path), "Could not open the file");
  }

  async #openFile(path: string): Promise<void> {
    if (path === this.files.current || !(await this.#mayLeave())) return;
    this.#switching = true;
    try {
      const document = await host.openFile(path);
      if (!document) return;
      this.document = document;
      this.files.current = path;
      this.notice = null;
      this.#editor?.open(document);
      this.#autosavePaused = false;
    } finally {
      this.#switching = false;
    }
    // On a narrow window the sidebar covers the text.
    if (window.matchMedia("(max-width: 720px)").matches) this.sidebar = null;
    this.#refreshFiles();
  }

  /** False when the file could not be created, so its name stays to be corrected. */
  async createFile(name: string): Promise<boolean> {
    try {
      const path = await host.createFile(name);
      await this.files.refresh();
      await this.#openFile(path);
      return true;
    } catch (error) {
      this.notice = { text: `Could not create the file: ${describe(error)}`, actions: [] };
      return false;
    }
  }

  toggleFolder(path: string): void {
    this.#report(this.files.toggle(path), "Could not read the folder");
  }

  async #openFolder(): Promise<void> {
    if (!(await host.openFolder())) return;
    this.sidebar = "files";
    this.#lastSidebar = "files";
    await this.files.restart();
  }

  async #openQuickly(): Promise<void> {
    if (this.panel === "files") {
      this.closePanel();
      return;
    }
    this.fileNames = await host.findFiles();
    this.panel = "files";
  }

  #refreshFiles(): void {
    if (this.sidebar === "files") this.#report(this.files.refresh(), "Could not read the folder");
  }

  #acceptPictures(parent: HTMLElement, editor: Editor): void {
    // Before the editor and the table cells, which would take only the text.
    parent.addEventListener(
      "paste",
      (event) => {
        const pictures = picturesIn(event.clipboardData);
        if (pictures.length === 0) return;
        event.preventDefault();
        event.stopPropagation();
        this.#report(this.#addPictures(pictures, null), "Could not add the picture");
      },
      true,
    );
    parent.addEventListener("dragover", (event) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    });
    parent.addEventListener(
      "drop",
      (event) => {
        const address = webPictureIn(event.dataTransfer);
        if (!address && !event.dataTransfer?.types.includes("Files")) return;
        event.preventDefault();
        event.stopPropagation();
        const pictures = address ? [] : picturesIn(event.dataTransfer);
        if (!address && pictures.length === 0) {
          this.notice = { text: "Only pictures can be dropped into the text.", actions: [] };
          return;
        }
        const position = editor.view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (address) this.#insertPictures([address], position);
        else this.#report(this.#addPictures(pictures, position), "Could not add the picture");
      },
      true,
    );
  }

  async #addPictures(pictures: readonly File[], position: number | null): Promise<void> {
    if (!this.#hasPlace(() => this.#addPictures(pictures, position))) return;
    const paths: string[] = [];
    for (const picture of pictures) {
      if (tooLarge(picture)) throw new Error(`${picture.name} is larger than 50 MB`);
      const data = await picture.arrayBuffer();
      paths.push(await host.addImage(pictureName(picture, new Date()), data));
    }
    this.#insertPictures(paths, position);
  }

  async #pickImages(): Promise<void> {
    if (this.#hasPlace(() => this.#pickImages()))
      this.#insertPictures(await host.pickImages(), null);
  }

  #insertPictures(paths: readonly string[], position: number | null): void {
    if (paths.length === 0) return;
    const text = paths.map(imageMarkdown).join(" ");
    if (position === null && activeTable()?.insert(text)) return;
    this.#editor?.insert(text, position);
  }

  /** Pictures are kept beside the document, so it needs a place first; then the work goes on. */
  #hasPlace(then: () => Promise<void>): boolean {
    if (this.document.dir !== null) return true;
    const text = "Save this document first, so its pictures have a place beside it.";
    this.#askToSave(text, then, "Could not add the picture");
    return false;
  }

  /** Does something with the document's file, once it has one. */
  #withFile(work: () => Promise<unknown>, failure: string): void {
    if (this.document.dir !== null) this.#report(work(), failure);
    else this.#askToSave("Save this document first, so it has a file.", work, failure);
  }

  #askToSave(text: string, then: () => Promise<unknown>, failure: string): void {
    const run = () => {
      const saved = this.save().then(() => (this.document.dir === null ? undefined : then()));
      this.#report(saved, failure);
    };
    this.notice = { text, actions: [{ title: "Save", run }] };
  }

  /** Null when the file has its new name, or else why not. */
  async rename(name: string): Promise<string | null> {
    try {
      await this.#relocate(() => host.rename(name));
      this.closePanel();
      return null;
    } catch (error) {
      const reason = describe(error);
      return `${reason[0]?.toUpperCase() ?? ""}${reason.slice(1)}.`;
    }
  }

  #moveTo(): Promise<void> {
    return this.#relocate(() => host.moveTo());
  }

  async #relocate(move: () => Promise<Place | null>): Promise<void> {
    await this.#autosaving?.catch(() => false);
    this.#switching = true;
    try {
      const place = await move();
      if (!place) return;
      this.document = { ...this.document, ...place };
      this.#editor?.place(place);
      this.#autosavePaused = false;
    } finally {
      this.#switching = false;
    }
    this.#refreshFiles();
    this.#autosaveSoon();
  }

  async #moveToTrash(): Promise<void> {
    this.#switching = true;
    let closing = false;
    try {
      closing = await host.moveToTrash();
    } finally {
      this.#switching = closing;
    }
    if (closing) await host.close();
  }

  /** Writes the document in another format, as `exports` names it. */
  async #export(format: string): Promise<void> {
    const editor = this.#editor;
    if (!editor) return;
    if (format === "pdf") {
      await this.#print();
      return;
    }
    if (format === "html" || format === "plain") {
      const { exportPage } = await import("./export");
      await host.exportHTML(await exportPage(this.#exportable(editor), format === "html"));
      return;
    }
    let { text } = editor;
    if (drawnFormats.has(format)) {
      const { convertiblePage } = await import("./export");
      text = await convertiblePage(this.#exportable(editor));
    }
    if ((await host.exportDocument(format, text)) !== "missing") return;
    this.notice = {
      text: "This format needs Pandoc, a free converter. Install it, then export again.",
      actions: [
        {
          title: "Get Pandoc",
          run: () =>
            this.#report(
              host.openLink("https://pandoc.org/installing.html"),
              "Could not open the page",
            ),
        },
      ],
    };
  }

  /** The system's dialog prints, and saves as PDF. */
  async #print(): Promise<void> {
    const editor = this.#editor;
    if (!editor) return;
    const { printPage } = await import("./export");
    await printPage(this.#exportable(editor));
    await host.print();
  }

  #exportable(editor: Editor): Page {
    return {
      text: editor.text,
      name: this.document.name,
      config: this.config,
      context: {
        dir: this.document.dir,
        remoteImages: this.config.settings.remoteImages,
        mediaBase: this.#start.mediaBase,
      },
    };
  }

  handleKey(event: KeyboardEvent): void {
    this.#lastKey = Date.now();
    // The dialog has the keyboard, and closes itself with Esc.
    if (isComposing(event) || this.offer) return;
    if (this.recorder) {
      event.preventDefault();
      event.stopPropagation();
      this.recorder(event);
      return;
    }
    // Esc in an open list closes the list, not the panel around it.
    const inList = event.target instanceof Element && event.target.closest("[data-own-escape]");
    if (event.key === "Escape" && this.panel && !inList) {
      event.preventDefault();
      this.closePanel();
      return;
    }
    const hit = this.keymap.find(({ chord }) => matches(chord, event));
    if (!hit || !this.#canRun(hit.id)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat || hit.id.startsWith("edit.")) this.run(hit.id);
  }

  toggle(panel: Exclude<Panel, null>): void {
    if (this.panel === panel) this.closePanel();
    else this.panel = panel;
  }

  closePanel(): void {
    this.panel = null;
    // Once the page that covered the text is gone, as it cannot be focused before.
    // What was chosen in the palette may have opened a panel, which then has the keyboard.
    void tick().then(() => {
      if (this.panel === null) this.#editor?.view.focus();
    });
  }

  goTo(heading: Heading): void {
    this.#editor?.goTo(heading.from);
  }

  /** Applies a change at once and writes it to settings.json after a short pause. */
  updateSettings(patch: Partial<Settings>): void {
    this.config = { ...this.config, settings: { ...this.config.settings, ...patch } };
    this.#applyLook();
    this.#editor?.applySettings(this.config.settings);
    if (patch.autosave) this.#autosaveSoon();
    this.#unsent = { ...this.#unsent, ...patch };
    clearTimeout(this.#settingsTimer);
    this.#settingsTimer = setTimeout(() => {
      this.#report(this.#writeSettings(), "Could not write settings.json");
    }, 200);
  }

  async #writeSettings(): Promise<void> {
    const unsent = this.#unsent;
    this.#unsent = {};
    this.#writing++;
    try {
      this.#written = Math.max(this.#written, await host.updateSettings(unsent));
    } finally {
      this.#writing--;
    }
  }

  /** Changes shortcuts at once and in keymap.json. Null brings back the command's own key. */
  updateKeymap(patch: Readonly<Record<string, string | null>>): void {
    const keymap = { ...this.config.keymap, ...patch };
    const kept = Object.entries(keymap).filter(
      (entry): entry is [string, string] => entry[1] !== null,
    );
    this.config = { ...this.config, keymap: Object.fromEntries(kept) };
    this.#report(host.updateKeymap(patch), "Could not write keymap.json");
  }

  /** Puts every choice back, and offers to undo that. */
  restoreDefaults(): void {
    const before = this.config.settings;
    this.updateSettings(defaultSettings);
    this.notice = {
      text: "Every setting is back to its default.",
      actions: [
        {
          title: "Undo",
          run: () => {
            this.notice = null;
            this.updateSettings(before);
          },
        },
      ],
    };
  }

  /** True once the text is on disk. */
  async save(options: Partial<SaveOptions> = {}): Promise<boolean> {
    const editor = this.#editor;
    const auto = options.auto ?? false;
    // One that began by itself is over in a moment, and may lack the latest words.
    if (!auto) await this.#autosaving?.catch(() => false);
    if (!editor || this.#saving || this.#switching) return false;
    this.#saving = true;
    try {
      const text = editor.view.state.doc;
      const result = await host.save(editor.text, {
        as: options.as ?? false,
        overwrite: options.overwrite ?? false,
        auto,
      });
      if (result.kind === "saved") {
        this.document = result.document;
        editor.markSaved(result.document, text);
        this.#autosavePaused = false;
        if (!auto) {
          this.notice = null;
          this.#refreshFiles();
        }
        return true;
      }
      if (result.kind === "conflict") this.#showConflict();
      if (result.kind === "missing") this.#showMissing();
      return false;
    } finally {
      this.#saving = false;
    }
  }

  /** Saves soon, unless more is typed before that. */
  #autosaveSoon(): void {
    clearTimeout(this.#autosaveTimer);
    if (this.#canAutosave()) this.#autosaveTimer = setTimeout(() => this.#autosave(), 1000);
  }

  #canAutosave(): boolean {
    const { autosave } = this.config.settings;
    return autosave && this.dirty && this.document.dir !== null && !this.#autosavePaused;
  }

  #autosave(): void {
    void this.#trySaving();
  }

  /** True once the text is on disk. A failure is shown once, and the rest is up to the user. */
  async #trySaving(): Promise<boolean> {
    clearTimeout(this.#autosaveTimer);
    if (this.#autosaving) await this.#autosaving;
    if (!this.#canAutosave()) return !this.dirty;
    this.#autosaving = this.save({ auto: true }).catch((error: unknown) => {
      this.#autosavePaused = true;
      this.notice = {
        text: `Could not save by itself: ${describe(error)}`,
        actions: [{ title: "Try again", run: () => this.#report(this.save(), "Could not save") }],
      };
      return false;
    });
    const saved = await this.#autosaving;
    this.#autosaving = null;
    // Something was typed meanwhile.
    if (saved) this.#autosaveSoon();
    return saved && !this.dirty;
  }

  #showMissing(): void {
    this.#autosavePaused = true;
    this.notice = {
      text: "This file was moved or deleted. Your text is still here.",
      actions: [
        { title: "Save it again", run: () => this.#report(this.save(), "Could not save") },
        { title: "Save As…", run: () => this.run("file.saveAs") },
      ],
    };
  }

  async #close(): Promise<void> {
    let leaves = false;
    try {
      if (await this.#mayLeave()) {
        // A choice made just now still waits for its pause.
        clearTimeout(this.#settingsTimer);
        if (Object.keys(this.#unsent).length > 0) await this.#writeSettings();
        leaves = true;
      }
    } finally {
      if (!leaves) await host.keepOpen();
    }
    if (leaves) await host.close();
  }

  /** Asks about unsaved changes. False when the user wants to stay. */
  async #mayLeave(): Promise<boolean> {
    if (!this.dirty || (await this.#trySaving())) return true;
    const choice = await host.confirmClose();
    return choice === "discard" || (choice === "save" && (await this.save()));
  }

  async #reload(): Promise<void> {
    this.#switching = true;
    try {
      this.document = await host.reload();
      this.#editor?.replaceText(this.document.text);
      this.notice = null;
      this.#autosavePaused = false;
    } finally {
      this.#switching = false;
    }
  }

  #fileChanged(): void {
    if (this.dirty) this.#showConflict();
    else this.#report(this.#reload(), "Could not read the changed file");
  }

  #showConflict(): void {
    this.#autosavePaused = true;
    this.notice = {
      text: "Another program changed this file.",
      actions: [
        {
          title: "Load that version",
          run: () => this.#report(this.#reload(), "Could not read the file"),
        },
        {
          title: "Keep mine",
          run: () => this.#report(this.save({ overwrite: true }), "Could not save"),
        },
      ],
    };
  }

  #configChanged(config: Config): void {
    // A copy read before the last change was written lacks it; the next one, read after, has it.
    const isOld = this.#writing > 0 || config.revision < this.#written;
    const settings = isOld ? this.config.settings : config.settings;
    this.config = { ...config, settings: { ...settings, ...this.#unsent } };
    this.#applyLook();
    this.#editor?.applySettings(this.config.settings);
    // Which files a folder shows is a setting too.
    this.#refreshFiles();
    this.#showProblems();
  }

  #showProblems(): void {
    const problems = this.config.problems;
    if (problems.length > 0) this.notice = { text: problems.join(" "), actions: [] };
  }

  #prefersDark(): boolean {
    const { appearance } = this.config.settings;
    return appearance === "system" ? this.#darkQuery.matches : appearance === "dark";
  }

  readonly #icons = document.head.appendChild(document.createElement("style"));

  #fontsRead: Promise<void> = Promise.resolve();

  /**
   * Reads the fonts again each time the choices are shown, so one installed meanwhile is there.
   * Done before a list of them opens, which then has all its names from the start.
   */
  loadFonts(): void {
    const read = async () => {
      const names = await host.listFonts();
      await measureFonts(names);
      this.fontNames = names;
    };
    this.#fontsRead = read();
    this.#report(this.#fontsRead, "Could not list the fonts");
  }

  /** Once the fonts are known, or could not be read. */
  async fontsReady(): Promise<void> {
    if (this.fontNames.length === 0) await this.#fontsRead.catch(() => {});
  }

  #lookTurn = 0;

  /** Settles once the look that was asked for last is in use, or could not be. */
  #look: Promise<unknown> = Promise.resolve();
  #revealed = false;

  /** Shows the window, which stays hidden until the page is as it should be seen. */
  async reveal(): Promise<void> {
    await this.#look.catch(() => {});
    // The letters too, as far as they come soon: they are in the app, not on a server.
    await Promise.race([document.fonts.ready, new Promise((done) => setTimeout(done, 300))]);
    this.#revealed = true;
    this.#tellPaper();
  }

  #tellPaper(): void {
    if (this.#revealed) this.#report(host.pageReady(paper()), "Could not color the window");
  }

  /** Changes the whole look in one step, once the style sheets it needs have loaded. */
  #applyLook(): void {
    const { settings, hasUserCSS, revision } = this.config;
    const { mediaBase } = this.#start;
    const dark = this.#prefersDark();
    const turn = ++this.#lookTurn;
    const theme = themeURL(dark ? settings.darkTheme : settings.lightTheme, this.config, mediaBase);
    const next = [
      nextStylesheet("theme", theme),
      nextStylesheet("user-css", hasUserCSS ? `${mediaBase}/config/user.css?${revision}` : null),
    ].filter((sheet) => sheet !== null);
    if (next.length === 0) {
      this.#showLook(dark);
      this.#tellPaper();
      return;
    }
    const show = async () => {
      await Promise.all(next.map(({ loaded }) => loaded));
      // Another choice was made meanwhile, and brings its own.
      if (turn !== this.#lookTurn) {
        for (const { link } of next) link.remove();
        return;
      }
      const root = document.documentElement;
      // Without this, what fades to its new color would trail behind the rest.
      root.dataset.switching = "";
      for (const { show } of next) show();
      this.#showLook(dark);
      flushSync();
      this.#editor?.themeChanged();
      getComputedStyle(root).getPropertyValue("color");
      this.#tellPaper();
      setTimeout(() => delete root.dataset.switching, 60);
    };
    this.#look = show();
    this.#report(this.#look, "Could not change the theme");
  }

  /** What the look takes besides style sheets. */
  #showLook(dark: boolean): void {
    const { settings } = this.config;
    const root = document.documentElement;
    this.dark = dark;
    root.style.setProperty("color-scheme", dark ? "dark" : "light");
    root.style.setProperty("--ui-step", dark ? "11%" : "7%");
    const set = (property: string, value: string | null) => {
      if (value === null) root.style.removeProperty(property);
      else root.style.setProperty(property, value);
    };
    const font = (name: string | null) => (name && fontStack(name)) || null;
    set("--user-font", font(settings.fontFamily));
    set("--user-heading-font", font(settings.headingFontFamily));
    set("--user-code-font", font(settings.codeFontFamily));
    for (const [property, value] of Object.entries(sizes(settings))) set(property, value);
    untrack(() => this.looks++);
    const { iconFiles, revision } = this.config;
    this.#icons.textContent = iconStyles(
      iconFiles,
      `${this.#start.mediaBase}/config/icons`,
      revision,
    );
  }

  #contentChanged(): void {
    clearTimeout(this.#contentTimer);
    this.#contentTimer = setTimeout(() => this.#readContent(), 250);
    this.#autosaveSoon();
  }

  #readContent(): void {
    if (!this.#editor) return;
    this.headings = this.#editor.headings();
    this.words = countWords(this.#editor.text);
    this.lines = this.#editor.view.state.doc.lines;
  }

  #report(work: Promise<unknown>, what: string): void {
    work.catch((error: unknown) => {
      this.notice = { text: `${what}: ${describe(error)}`, actions: [] };
    });
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The page's background as red, green and blue, whatever way the theme writes it. */
function paper(): number[] {
  const context = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  if (!context) return [255, 255, 255];
  context.fillStyle = getComputedStyle(document.body).backgroundColor;
  context.fillRect(0, 0, 1, 1);
  return [...context.getImageData(0, 0, 1, 1).data.subarray(0, 3)];
}

/** Loads a style sheet beside the one in use, unless that is the same one. */
function nextStylesheet(id: string, href: string | null) {
  const current = document.getElementById(id);
  if (!current || current.getAttribute("href") === href) return null;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  // Loads, but does not apply yet.
  link.media = "not all";
  const loaded = new Promise<void>((resolve) => {
    if (href === null) {
      resolve();
      return;
    }
    // A theme that is gone leaves the default colors.
    link.onload = link.onerror = () => resolve();
    link.href = href;
  });
  current.after(link);
  const show = () => {
    current.remove();
    link.id = id;
    link.media = "all";
  };
  return { link, loaded, show };
}

const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });

export function countWords(text: string): number {
  // Splitting on spaces is enough, and far faster, unless the text has scripts written without them.
  if (!/[\u0e00-\u0eff\u3040-\u30ff\u3400-\u9fff]/.test(text)) {
    return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu)?.length ?? 0;
  }
  let count = 0;
  for (const { isWordLike } of segmenter.segment(text)) if (isWordLike) count++;
  return count;
}
