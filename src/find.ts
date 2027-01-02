import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceAll,
  replaceNext,
  SearchQuery,
  search,
  searchPanelOpen,
  selectMatches,
  setSearchQuery,
} from "@codemirror/search";
import type { EditorState, Extension } from "@codemirror/state";
import {
  EditorView,
  keymap,
  type Panel,
  runScopeHandlers,
  type ViewUpdate,
} from "@codemirror/view";
import { iconMarkup } from "./icons";
import { isComposing } from "./keys";

/** Counting stops here, so a single letter in a huge file stays quick. */
const countLimit = 10_000;

interface Match {
  readonly from: number;
  readonly to: number;
}

export function findMatches(state: EditorState, query: SearchQuery): Match[] {
  const matches: Match[] = [];
  if (!query.valid) return matches;
  const cursor = query.getCursor(state);
  for (let next = cursor.next(); !next.done; next = cursor.next()) {
    matches.push({ from: next.value.from, to: next.value.to });
    if (matches.length === countLimit) break;
  }
  return matches;
}

/** "3 of 12", or what else there is to say about a search. */
export function describeMatches(
  query: SearchQuery,
  matches: readonly Match[],
  selection: Match,
): string {
  if (!query.search) return "";
  if (!query.valid) return "Not valid";
  if (matches.length === 0) return "No results";
  const total = matches.length.toLocaleString() + (matches.length === countLimit ? "+" : "");
  const current = matches.findIndex(
    ({ from, to }) => from === selection.from && to === selection.to,
  );
  return current < 0 ? `${total} found` : `${(current + 1).toLocaleString()} of ${total}`;
}

/** Closes the bar and lets go of the match, so nothing stays marked in the text. */
function closeFind(view: EditorView): boolean {
  if (!searchPanelOpen(view.state)) return false;
  const { main } = view.state.selection;
  const isMatch = findMatches(view.state, getSearchQuery(view.state)).some(
    ({ from, to }) => from === main.from && to === main.to,
  );
  closeSearchPanel(view);
  if (isMatch) view.dispatch({ selection: { anchor: main.to } });
  view.focus();
  return true;
}

const icons = {
  previous: "m4 10 4-4 4 4",
  next: "m4 6 4 4 4-4",
  close: "m4.5 4.5 7 7m0-7-7 7",
  expand: "m6 4 4 4-4 4",
};

function button(label: string, content: string, run: () => void): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.title = label;
  element.setAttribute("aria-label", label);
  if (content in icons) {
    const path = icons[content as keyof typeof icons];
    element.innerHTML = iconMarkup(`find-${content}`, path);
  } else element.textContent = content;
  element.addEventListener("click", run);
  return element;
}

function field(label: string): HTMLInputElement {
  const element = document.createElement("input");
  element.placeholder = label;
  element.setAttribute("aria-label", label);
  element.spellcheck = false;
  element.autocomplete = "off";
  return element;
}

class FindBar implements Panel {
  readonly dom = document.createElement("div");
  readonly top = true;
  readonly #view: EditorView;
  readonly #find = field("Find");
  readonly #replace = field("Replace with");
  readonly #count = document.createElement("span");
  readonly #options: Record<"caseSensitive" | "wholeWord" | "regexp", HTMLButtonElement>;
  readonly #steps: HTMLButtonElement[];
  #query: SearchQuery;
  #matches: Match[];

  constructor(view: EditorView) {
    this.#view = view;
    this.#query = getSearchQuery(view.state);
    this.#matches = findMatches(view.state, this.#query);
    this.dom.id = "find";
    this.dom.className = "md-find";
    this.dom.setAttribute("role", "search");

    this.#find.setAttribute("main-field", "true");
    this.#count.className = "md-find-count";
    this.#count.setAttribute("role", "status");
    this.#options = {
      caseSensitive: this.#option("Match case", "Aa"),
      wholeWord: this.#option("Whole words", "W"),
      regexp: this.#option("Regular expression", ".*"),
    };
    this.#steps = [
      button("Previous match (Shift+Return)", "previous", () => findPrevious(view)),
      button("Next match (Return)", "next", () => findNext(view)),
    ];

    const box = document.createElement("div");
    box.className = "md-find-box";
    box.append(this.#find, this.#count, ...Object.values(this.#options));
    const replaceRow = document.createElement("div");
    replaceRow.className = "md-find-row";
    replaceRow.hidden = !this.#query.replace;
    const replaceBox = document.createElement("div");
    replaceBox.className = "md-find-box";
    replaceBox.append(this.#replace);
    const one = button("Replace this match (Return)", "Replace", () => replaceNext(view));
    const all = button("Replace every match", "All", () => replaceAll(view));
    one.className = "md-find-text";
    all.className = "md-find-text";
    replaceRow.append(replaceBox, one, all);
    const expand = button("Replace", "expand", () => {
      replaceRow.hidden = !replaceRow.hidden;
      expand.setAttribute("aria-expanded", String(!replaceRow.hidden));
      (replaceRow.hidden ? this.#find : this.#replace).focus();
    });
    expand.className = "md-find-expand";
    expand.setAttribute("aria-expanded", String(!replaceRow.hidden));
    const row = document.createElement("div");
    row.className = "md-find-row";
    row.append(
      expand,
      box,
      ...this.#steps,
      button("Close (Esc)", "close", () => closeFind(view)),
    );
    this.dom.append(row, replaceRow);

    this.#find.addEventListener("input", () => this.#search(true));
    this.#replace.addEventListener("input", () => this.#search(false));
    this.dom.addEventListener("keydown", (event) => this.#key(event));
    this.#show();
  }

  #option(label: string, text: string): HTMLButtonElement {
    const element = button(label, text, () => {
      const isOn = element.getAttribute("aria-pressed") === "true";
      element.setAttribute("aria-pressed", String(!isOn));
      this.#search(true);
      this.#find.focus();
    });
    element.className = "md-find-option";
    return element;
  }

  mount(): void {
    this.#find.select();
  }

  update(update: ViewUpdate): void {
    const query = getSearchQuery(update.state);
    const isNew = !query.eq(this.#query);
    if (isNew || update.docChanged) {
      this.#query = query;
      this.#matches = findMatches(update.state, query);
    }
    if (isNew || update.docChanged || update.selectionSet) this.#show();
  }

  #isOn(name: "caseSensitive" | "wholeWord" | "regexp"): boolean {
    return this.#options[name].getAttribute("aria-pressed") === "true";
  }

  /** Searches for what the bar says and, from the cursor on, goes to the first match. */
  #search(jump: boolean): void {
    const view = this.#view;
    const query = new SearchQuery({
      search: this.#find.value,
      replace: this.#replace.value,
      caseSensitive: this.#isOn("caseSensitive"),
      wholeWord: this.#isOn("wholeWord"),
      regexp: this.#isOn("regexp"),
      literal: true,
    });
    view.dispatch({ effects: setSearchQuery.of(query) });
    if (!jump) return;
    const { from } = view.state.selection.main;
    const match = this.#matches.find((candidate) => candidate.from >= from) ?? this.#matches[0];
    if (!match) return;
    view.dispatch({
      selection: { anchor: match.from, head: match.to },
      effects: scrollToMatch(match),
      userEvent: "select.search",
    });
  }

  #show(): void {
    const query = this.#query;
    if (this.#find.value !== query.search) this.#find.value = query.search;
    if (this.#replace.value !== query.replace) this.#replace.value = query.replace;
    for (const name of ["caseSensitive", "wholeWord", "regexp"] as const) {
      this.#options[name].setAttribute("aria-pressed", String(query[name]));
    }
    const text = describeMatches(query, this.#matches, this.#view.state.selection.main);
    if (this.#count.textContent !== text) this.#count.textContent = text;
    const isEmpty = query.search !== "" && this.#matches.length === 0;
    this.dom.classList.toggle("md-find-none", isEmpty);
    for (const step of this.#steps) step.disabled = this.#matches.length === 0;
  }

  #key(event: KeyboardEvent): void {
    if (isComposing(event)) return;
    if (runScopeHandlers(this.#view, event, "search-panel")) {
      event.preventDefault();
    } else if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      if (event.target === this.#replace) replaceNext(this.#view);
      else if (event.altKey) selectMatches(this.#view);
      else if (event.shiftKey) findPrevious(this.#view);
      else findNext(this.#view);
    }
  }
}

function scrollToMatch({ from }: Match) {
  return EditorView.scrollIntoView(from, { y: "nearest", yMargin: 110 });
}

export const find: Extension = [
  search({ top: true, literal: true, createPanel: (view) => new FindBar(view), scrollToMatch }),
  keymap.of([{ key: "Escape", run: closeFind, scope: "editor search-panel" }]),
];
