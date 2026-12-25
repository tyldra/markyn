import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { deleteMarkupBackward, insertNewlineContinueMarkup } from "@codemirror/lang-markdown";
import { indentUnit, syntaxTree } from "@codemirror/language";
import { searchKeymap } from "@codemirror/search";
import { Compartment, EditorState, type Extension, type Text } from "@codemirror/state";
import {
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  keymap,
} from "@codemirror/view";
import type { OpenedDocument } from "./bridge";
import { type CompletionHost, completions } from "./complete";
import type { Settings } from "./config";
import { find } from "./find";
import { allHeadings, type Heading } from "./headings";
import { linkPreview } from "./hover";
import { markdownSupport, mdxSupport } from "./language";
import { lineSeparatorFor } from "./lineEndings";
import { lineNumbers } from "./lineNumbers";
import { linkAddress } from "./links";
import { isMdx } from "./mdx";
import { blockPreview } from "./preview/blocks";
import { inlinePreview } from "./preview/inline";
import { attention, previewOptions, setPointerDown } from "./preview/state";
import { positionInTable } from "./preview/table";
import { slug } from "./urls";

export interface Modes {
  readonly source: boolean;
  readonly focus: boolean;
  readonly typewriter: boolean;
}

export interface EditorEvents {
  dirty(dirty: boolean): void;
  /** The text changed or the file finished parsing. */
  content(): void;
  scrolled(topPosition: number): void;
  openLink(href: string): void;
  run(id: string): void;
  linkTargets: CompletionHost["linkTargets"];
}

const pointerFreeze = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (event.button !== 0) return false;
    const release = () => {
      window.removeEventListener("mouseup", release, true);
      // After CodeMirror has handled the same mouse up.
      setTimeout(() => view.dispatch({ effects: setPointerDown.of(false) }), 0);
    };
    window.addEventListener("mouseup", release, true);
    view.dispatch({ effects: setPointerDown.of(true) });
    return false;
  },
});

const typewriter = EditorView.updateListener.of((update) => {
  if (!update.selectionSet && !update.docChanged) return;
  const { head } = update.state.selection.main;
  const { view } = update;
  requestAnimationFrame(() =>
    view.dispatch({ effects: EditorView.scrollIntoView(head, { y: "center" }) }),
  );
});

/** Past the properties at the top, where typing would break them. */
function startOfText(text: string): number {
  const top = /^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?(?:---|\.\.\.)[ \t]*(?:(?:\r?\n)+|$)/.exec(text);
  return (top?.[0] ?? "").replaceAll("\r\n", "\n").length;
}

/** One CodeMirror view. The Markdown text is the document; the preview only decorates it. */
export class Editor {
  readonly view: EditorView;
  readonly #events: EditorEvents;
  readonly #language = new Compartment();
  readonly #mode = new Compartment();
  readonly #options = new Compartment();
  readonly #extras = new Compartment();
  readonly #mediaBase: string;
  #settings: Settings;
  #modes: Modes = { source: false, focus: false, typewriter: false };
  #dir: string | null;
  #mdx: boolean;
  #saved: Text;
  #dirty = false;
  #look = 0;

  constructor(
    parent: HTMLElement,
    document: OpenedDocument,
    settings: Settings,
    mediaBase: string,
    events: EditorEvents,
  ) {
    this.#events = events;
    this.#settings = settings;
    this.#mediaBase = mediaBase;
    this.#dir = document.dir;
    this.#mdx = isMdx(document.name);
    this.view = new EditorView({ parent, state: this.#createState(document.text) });
    this.#saved = this.view.state.doc;
    // Not a handler of the editor's, which hears nothing from tables and other drawn blocks.
    this.view.contentDOM.addEventListener("click", (event) => this.#followLink(event, this.view));
    this.view.scrollDOM.addEventListener("scroll", () => this.#reportScroll(), { passive: true });
  }

  #createState(text: string): EditorState {
    return EditorState.create({
      doc: text,
      selection: { anchor: startOfText(text) },
      extensions: [
        EditorState.lineSeparator.of(lineSeparatorFor(text)),
        EditorState.allowMultipleSelections.of(true),
        history(),
        drawSelection(),
        dropCursor(),
        find,
        completions({
          run: (id) => this.#events.run(id),
          headings: () => this.headings(),
          linkTargets: () => this.#events.linkTargets(),
        }),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ "aria-label": "Document", "aria-multiline": "true" }),
        attention,
        pointerFreeze,
        this.#language.of(this.#mdx ? mdxSupport : markdownSupport),
        this.#options.of(this.#optionExtensions()),
        this.#mode.of(this.#modeExtensions()),
        this.#extras.of(this.#extraExtensions()),
        keymap.of([
          { key: "Enter", run: insertNewlineContinueMarkup },
          { key: "Backspace", run: deleteMarkupBackward },
          indentWithTab,
          ...searchKeymap,
          ...historyKeymap,
          ...defaultKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) this.#reportDirty();
          if (update.docChanged || syntaxTree(update.state) !== syntaxTree(update.startState)) {
            this.#events.content();
          }
        }),
      ],
    });
  }

  #optionExtensions(): Extension {
    return previewOptions.of({
      dir: this.#dir,
      mdx: this.#mdx,
      remoteImages: this.#settings.remoteImages,
      mediaBase: this.#mediaBase,
      showSymbols: this.#settings.showSymbols,
      look: this.#look,
    });
  }

  #modeExtensions(): Extension {
    return this.#modes.source
      ? EditorView.editorAttributes.of({ class: "md-source" })
      : [
          blockPreview,
          inlinePreview,
          linkPreview,
          EditorView.editorAttributes.of({ class: "md-preview" }),
        ];
  }

  #extraExtensions(): Extension {
    const { lineNumbers: numbers, spellcheck, tabSize } = this.#settings;
    return [
      numbers ? lineNumbers : [],
      EditorState.tabSize.of(tabSize),
      indentUnit.of(" ".repeat(tabSize)),
      EditorView.contentAttributes.of({ spellcheck: String(spellcheck) }),
      this.#modes.focus
        ? [highlightActiveLine(), EditorView.editorAttributes.of({ class: "md-focus" })]
        : [],
      this.#modes.typewriter ? typewriter : [],
    ];
  }

  get text(): string {
    return this.view.state.sliceDoc();
  }

  get modes(): Modes {
    return this.#modes;
  }

  applySettings(settings: Settings): void {
    this.#settings = settings;
    this.view.dispatch({
      effects: [
        this.#options.reconfigure(this.#optionExtensions()),
        this.#extras.reconfigure(this.#extraExtensions()),
      ],
    });
  }

  /** Draws again what takes its colors from the theme, once that has loaded. */
  themeChanged(): void {
    this.#look++;
    this.view.dispatch({ effects: this.#options.reconfigure(this.#optionExtensions()) });
  }

  setModes(modes: Partial<Modes>): void {
    const before = this.#modes;
    this.#modes = { ...before, ...modes };
    if (before.source === this.#modes.source) {
      this.view.dispatch({ effects: this.#extras.reconfigure(this.#extraExtensions()) });
      return;
    }
    // Keep the cursor, or else the first visible line, at the same height on screen.
    const { view } = this;
    const { head } = view.state.selection.main;
    const top = view.scrollDOM.getBoundingClientRect().top;
    const cursor = view.coordsAtPos(head);
    const bottom = view.scrollDOM.getBoundingClientRect().bottom;
    const visible = cursor !== null && cursor.top >= top && cursor.bottom <= bottom;
    const anchor = visible ? head : view.lineBlockAtHeight(view.scrollDOM.scrollTop).from;
    const offset = visible && cursor ? cursor.top - top : 0;
    view.dispatch({
      effects: [
        this.#mode.reconfigure(this.#modeExtensions()),
        EditorView.scrollIntoView(anchor, { y: "start", yMargin: offset }),
      ],
    });
  }

  /** Records what is on disk now. */
  markSaved(document: OpenedDocument, text: Text): void {
    this.#saved = text;
    this.place(document);
    this.#reportDirty();
  }

  /** Follows the file to another name or folder. */
  place(document: Pick<OpenedDocument, "name" | "dir">): void {
    const mdx = isMdx(document.name);
    if (document.dir !== this.#dir || mdx !== this.#mdx) {
      this.#dir = document.dir;
      this.#mdx = mdx;
      this.view.dispatch({
        effects: [
          this.#language.reconfigure(mdx ? mdxSupport : markdownSupport),
          this.#options.reconfigure(this.#optionExtensions()),
        ],
      });
    }
  }

  /** Shows another file, with a history of its own. */
  open(document: OpenedDocument): void {
    this.#dir = document.dir;
    this.#mdx = isMdx(document.name);
    this.view.setState(this.#createState(document.text));
    this.#saved = this.view.state.doc;
    this.view.scrollDOM.scrollTop = 0;
    this.#reportDirty();
    this.#events.content();
    this.view.focus();
  }

  /** Puts text at a position, or in place of the selection. */
  insert(text: string, position: number | null): void {
    const { main } = this.view.state.selection;
    const length = this.view.state.doc.length;
    const from = position === null ? main.from : Math.min(position, length);
    const to = position === null ? main.to : from;
    this.view.dispatch({
      changes: { from, to, insert: text },
      selection: { anchor: from + text.length },
      scrollIntoView: true,
      userEvent: "input.paste",
    });
    this.view.focus();
  }

  /** Takes in a version another program wrote, changing only the part that differs. */
  replaceText(text: string): void {
    const { state } = this.view;
    if (lineSeparatorFor(text) !== state.lineBreak) {
      this.view.setState(this.#createState(text));
      this.#saved = this.view.state.doc;
    } else {
      const next = state.toText(text);
      const before = state.doc.toString();
      const after = next.toString();
      let start = 0;
      const shortest = Math.min(before.length, after.length);
      while (start < shortest && before[start] === after[start]) start++;
      let end = 0;
      while (end < shortest - start && before.at(-1 - end) === after.at(-1 - end)) end++;
      this.#saved = next;
      this.view.dispatch({
        changes: {
          from: start,
          to: before.length - end,
          insert: next.slice(start, after.length - end),
        },
      });
    }
    this.#reportDirty();
    this.#events.content();
  }

  headings(): Heading[] {
    return allHeadings(this.view.state);
  }

  goTo(position: number): void {
    this.view.dispatch({
      selection: { anchor: position },
      effects: EditorView.scrollIntoView(position, { y: "start", yMargin: 24 }),
    });
    this.view.focus();
  }

  #reportDirty(): void {
    const dirty = !this.view.state.doc.eq(this.#saved);
    if (dirty === this.#dirty) return;
    this.#dirty = dirty;
    this.#events.dirty(dirty);
  }

  #reportScroll(): void {
    this.#events.scrolled(this.view.lineBlockAtHeight(this.view.scrollDOM.scrollTop + 40).from);
  }

  /** Command-click (Control-click off the Mac) opens a link; a plain click edits it. */
  #followLink(event: MouseEvent, view: EditorView): void {
    if (!event.metaKey && !event.ctrlKey) return;
    const note = footnoteAt(view, event);
    if (note !== null) {
      event.preventDefault();
      this.goTo(note);
      return;
    }
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
    const href = anchor?.getAttribute("href") ?? linkAt(view, event);
    if (!href) return;
    event.preventDefault();
    if (href.startsWith("#")) {
      const wanted = decodeURIComponent(href.slice(1)).toLowerCase();
      const target = this.headings().find((heading) => slug(heading.text) === wanted);
      if (target) this.goTo(target.from);
    } else this.#events.openLink(href);
  }
}

/** The other end of the footnote under the mouse: its text, or where it is mentioned. */
function footnoteAt(view: EditorView, event: MouseEvent): number | null {
  // Inside a drawn block, the nearest place in the text is only its edge.
  if (event.target instanceof Element && event.target.closest(".md-block")) return null;
  const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
  if (position === null) return null;
  for (const side of [1, -1] as const) {
    const node = syntaxTree(view.state).resolveInner(position, side);
    if (!node.name.startsWith("Footnote")) continue;
    const text = view.state.doc.toString();
    const id = view.state.sliceDoc(node.from, node.to).replace(/\].*$/, "]");
    const isLabel = node.name === "FootnoteLabel";
    for (let at = text.indexOf(id); at >= 0; at = text.indexOf(id, at + 1)) {
      const isNote = text[at + id.length] === ":" && (at === 0 || text[at - 1] === "\n");
      if (isNote !== isLabel) return at;
    }
  }
  return null;
}

function linkAt(view: EditorView, event: MouseEvent): string | null {
  const position =
    positionInTable(view, event) ?? view.posAtCoords({ x: event.clientX, y: event.clientY });
  if (position === null) return null;
  for (let node = syntaxTree(view.state).resolveInner(position, 1); ; ) {
    if (node.name === "URL" && node.parent?.name !== "Link") {
      return view.state.sliceDoc(node.from, node.to);
    }
    if (node.name === "Link") {
      return linkAddress(view.state, node);
    }
    if (!node.parent) return null;
    node = node.parent;
  }
}
