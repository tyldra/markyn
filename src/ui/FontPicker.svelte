<script lang="ts">
import { tick, untrack } from "svelte";
import { fontStack, isPictorial, monospaced } from "../fonts";
import { isComposing } from "../keys";
import type { Session } from "../session.svelte";

interface Props {
  readonly session: Session;
  readonly title: string;
  readonly value: string | null;
  /** What no choice means. */
  readonly none: string;
  readonly code?: boolean;
  readonly open: boolean;
  ontoggle(open: boolean): void;
  onchoose(name: string | null): void;
}

const { session, title, value, none, code = false, open, ontoggle, onchoose }: Props = $props();
const uid = $props.id();

let query = $state("");
let active = $state(0);
let button: HTMLButtonElement | undefined = $state();
let list: HTMLElement | undefined = $state();

const system = $derived(code ? "ui-monospace" : "system-ui");
const named = (name: string | null) => (name === null ? none : name === system ? "System" : name);
const face = (name: string | null) =>
  name && !isPictorial(name)
    ? `${fontStack(name)}, ${code ? "monospace" : "system-ui"}`
    : undefined;
const installed = $derived(!open ? [] : code ? monospaced(session.fontNames) : session.fontNames);
const found: (string | null)[] = $derived(
  [null, system, ...installed].filter((name) =>
    named(name).toLowerCase().includes(query.trim().toLowerCase()),
  ),
);

/** Moves the list alone, never the page around it. */
async function reveal(where: "nearest" | "center"): Promise<void> {
  await tick();
  const row = list?.querySelector(".active")?.getBoundingClientRect();
  if (!list || !row) return;
  const box = list.getBoundingClientRect();
  const above = row.top - box.top;
  const below = row.bottom - box.bottom;
  if (where === "center") list.scrollTop += (above + below) / 2;
  else if (above < 0) list.scrollTop += above;
  else if (below > 0) list.scrollTop += below;
}

async function toggle(): Promise<void> {
  const opens = !open;
  if (opens) {
    query = "";
    await session.fontsReady();
  }
  ontoggle(opens);
}

function close(): void {
  ontoggle(false);
  button?.focus();
}

function choose(name: string | null | undefined): void {
  if (name === undefined) return;
  active = found.indexOf(name);
  onchoose(name);
}

function onkeydown(event: KeyboardEvent): void {
  if (isComposing(event)) return;
  const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
  if (step !== 0 && found.length > 0) {
    active = (active + step + found.length) % found.length;
    void reveal("nearest");
  } else if (event.key === "Enter") {
    choose(found[active]);
    close();
  } else if (event.key === "Escape") {
    close();
  } else return;
  event.preventDefault();
  event.stopPropagation();
}

// The list opens at the font in use. Choosing one moves nothing.
$effect(() => {
  if (!open || installed.length === 0) return;
  const names = [null, system, ...installed];
  active = Math.max(0, names.indexOf(untrack(() => value)));
  void reveal("center");
});
</script>

<div class="font">
  <button
    type="button"
    class="row"
    aria-expanded={open}
    aria-controls="{uid}-list"
    onclick={toggle}
    bind:this={button}
  >
    <span>{title}</span>
    <span class="current" style:font-family={face(value)}>{named(value)}</span>
    <svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true" data-icon="open-list"><path d="m1 1 4 4 4-4" /></svg>
  </button>
  {#if open}
    <div
      class="choices"
      data-own-escape
      {@attach (element) => element.scrollIntoView({ block: "nearest" })}
    >
      <input
        type="text"
        role="combobox"
        aria-label="Find a font for {title.toLowerCase()}"
        aria-expanded="true"
        aria-controls="{uid}-list"
        aria-activedescendant={found.length > 0 ? `${uid}-${active}` : undefined}
        placeholder="Find a font"
        spellcheck="false"
        autocomplete="off"
        bind:value={query}
        oninput={() => (active = 0)}
        {onkeydown}
        {@attach (element) => element.focus({ preventScroll: true })}
      />
      <div class="list" role="listbox" id="{uid}-list" aria-label="{title} font" bind:this={list}>
        {#each found as name, index (name)}
          <div
            role="option"
            tabindex="-1"
            id="{uid}-{index}"
            class={{ active: index === active }}
            aria-selected={name === value}
            style:font-family={face(name)}
            onmousedown={(event) => event.preventDefault()}
            onclick={() => choose(name)}
            onkeydown={() => {}}
          >
            {named(name)}
          </div>
        {:else}
          <p>No font matches “{query}”.</p>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .row {
    display: flex;
    gap: 8px;
    align-items: center;
    box-sizing: border-box;
    width: calc(100% + 20px);
    min-height: 32px;
    margin-inline: -10px;
    padding: 0 10px;
    border: 0;
    border-radius: calc(7px * var(--md-corners));
    background: none;
    color: var(--ui-text);
    font: inherit;
  }

  .row:hover {
    background: var(--ui-fill);
  }

  .current {
    flex: 1;
    overflow: hidden;
    color: var(--ui-muted);
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  svg {
    flex: none;
    fill: none;
    stroke: var(--ui-muted);
    stroke-width: calc(1.5 * var(--md-icon-weight));
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: rotate 0.15s ease-out;
  }

  [aria-expanded="true"] svg {
    rotate: 180deg;
  }

  .choices {
    margin: 4px 0 10px;
    overflow: hidden;
    border-radius: calc(9px * var(--md-corners));
    background: var(--ui-fill);
  }

  input {
    box-sizing: border-box;
    width: 100%;
    padding: 9px 12px;
    border: 0;
    border-bottom: var(--md-line-width) solid var(--md-line);
    outline: none;
    background: none;
    color: var(--ui-text);
    font: inherit;
  }

  input::placeholder {
    color: var(--ui-muted);
  }

  .list {
    max-height: 216px;
    box-sizing: border-box;
    padding: 4px;
    overflow-y: auto;
  }

  [role="option"] {
    display: flex;
    align-items: center;
    box-sizing: border-box;
    height: 30px;
    padding: 0 8px;
    overflow: hidden;
    border-radius: calc(6px * var(--md-corners));
    font-size: 14px;
    white-space: nowrap;
    /* Hundreds of fonts: load only the ones in view. */
    content-visibility: auto;
  }

  [role="option"]:is(:hover, .active) {
    background: var(--ui-fill);
  }

  [aria-selected="true"] {
    color: var(--md-accent-text);
  }

  p {
    margin: 8px;
    color: var(--ui-muted);
  }

  @media (prefers-reduced-motion: reduce) {
    svg {
      transition: none;
    }
  }
</style>
