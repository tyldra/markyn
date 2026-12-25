import { syntaxTree } from "@codemirror/language";
import { type Extension, StateEffect, StateField } from "@codemirror/state";
import {
  type EditorView,
  hoverTooltip,
  showTooltip,
  type Tooltip,
  ViewPlugin,
} from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { renderFragment } from "./html";
import { linkAddress } from "./links";
import { previewOptions } from "./preview/state";

const hoverTime = 350;

const inText = hoverTooltip(
  (view, position, side) => {
    let node: SyntaxNode | null = syntaxTree(view.state).resolveInner(position, side);
    while (node && !/^(?:Link|FootnoteReference)$/.test(node.name)) node = node.parent;
    if (!node) return null;
    const content = node.name === "Link" ? linkContent(view, node) : noteContent(view, node);
    if (!content) return null;
    const tooltip: Tooltip = {
      pos: node.from,
      end: node.to,
      above: true,
      create: () => ({ dom: content }),
    };
    return tooltip;
  },
  { hoverTime },
);

const setBlockCard = StateEffect.define<Tooltip | null>();

const blockCard = StateField.define<Tooltip | null>({
  create: () => null,
  update(shown, transaction) {
    for (const effect of transaction.effects) if (effect.is(setBlockCard)) return effect.value;
    return transaction.docChanged ? null : shown;
  },
  provide: (field) => showTooltip.from(field),
});

/** The same card for links in tables and other drawn blocks, which the editor sees as one piece. */
const inBlocks = ViewPlugin.fromClass(
  class {
    readonly #view: EditorView;
    readonly #events = new AbortController();
    #link: Element | null = null;
    #timer = 0;

    constructor(view: EditorView) {
      this.#view = view;
      const { signal } = this.#events;
      const { contentDOM } = view;
      contentDOM.addEventListener("mouseover", (event) => this.#rest(event.target), { signal });
      contentDOM.addEventListener("mouseleave", () => this.#rest(null), { signal });
      contentDOM.addEventListener("mousedown", () => this.#rest(null), { signal });
    }

    #rest(target: EventTarget | null): void {
      const link = target instanceof Element ? target.closest(".md-block a[href]") : null;
      if (link === this.#link) return;
      this.#link = link;
      clearTimeout(this.#timer);
      if (this.#view.state.field(blockCard)) this.#show(null);
      if (link) this.#timer = window.setTimeout(() => this.#show(link), hoverTime);
    }

    #show(link: Element | null): void {
      const block = link?.isConnected ? link.closest(".md-block") : null;
      const tooltip: Tooltip | null =
        link && block
          ? {
              pos: this.#view.posAtDOM(block),
              above: true,
              create: () => {
                const dom = linkCard(link.getAttribute("href") ?? "");
                dom.classList.add("cm-tooltip-hover");
                return { dom, getCoords: () => link.getBoundingClientRect() };
              },
            }
          : null;
      this.#view.dispatch({ effects: setBlockCard.of(tooltip) });
    }

    destroy(): void {
      clearTimeout(this.#timer);
      this.#events.abort();
    }
  },
);

/** What a link leads to or a footnote says, shown while the mouse rests on it. */
export const linkPreview: Extension = [inText, blockCard, inBlocks];

function card(kind: string): HTMLElement {
  const element = document.createElement("div");
  element.className = `md-hover md-hover-${kind}`;
  return element;
}

function linkContent(view: EditorView, node: SyntaxNode): HTMLElement | null {
  const address = linkAddress(view.state, node);
  return address === null ? null : linkCard(address);
}

function linkCard(text: string): HTMLElement {
  const element = card("link");
  const address = document.createElement("span");
  try {
    address.textContent = decodeURI(text);
  } catch {
    address.textContent = text;
  }
  const hint = document.createElement("kbd");
  const isMac = document.documentElement.dataset.platform === "macos";
  hint.textContent = isMac ? "⌘ click" : "Ctrl click";
  element.append(address, hint);
  return element;
}

function noteContent(view: EditorView, node: SyntaxNode): HTMLElement | null {
  const label = `${view.state.sliceDoc(node.from, node.to)}:`;
  const { doc } = view.state;
  for (let number = doc.lines; number > 0; number--) {
    const { text } = doc.line(number);
    if (!text.startsWith(label)) continue;
    const element = card("note");
    const note = text.slice(label.length).trim();
    element.append(renderFragment(note, view.state.facet(previewOptions), { inline: true }));
    return element;
  }
  return null;
}
