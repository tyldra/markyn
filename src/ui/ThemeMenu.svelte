<script lang="ts">
import { tick } from "svelte";
import type { Session } from "../session.svelte";
import { themesFor } from "./choices";

/** The theme in use, which opens to a list where moving through it tries each one on the page. */
const { session }: { session: Session } = $props();
const uid = $props.id();
const dark = $derived(session.dark);
const value = $derived(
  dark ? session.config.settings.darkTheme : session.config.settings.lightTheme,
);
const themes = $derived(themesFor(session, dark));
const current = $derived(themes.find(({ name }) => name === value) ?? themes[0]);
let open = $state(false);
let button: HTMLButtonElement | undefined = $state();
let list: HTMLElement | undefined = $state();

async function toggle(): Promise<void> {
  open = !open;
  if (!open) return;
  await tick();
  const chosen = list?.querySelector<HTMLInputElement>(":checked");
  chosen?.closest("label")?.scrollIntoView({ block: "nearest" });
  chosen?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
}

function onkeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape" && event.key !== "Enter") return;
  event.preventDefault();
  event.stopPropagation();
  open = false;
  button?.focus();
}
</script>

{#snippet swatch(colors: (typeof themes)[number]["colors"])}
  <span
    class="swatch"
    aria-hidden="true"
    style:--paper={colors?.paper}
    style:--accent={colors?.accent}
    style:--keyword={colors?.["code-keyword"]}
    style:--string={colors?.["code-string"]}><i></i><i></i><i></i></span
  >
{/snippet}

<button
  type="button"
  class="row"
  aria-expanded={open}
  aria-controls="{uid}-list"
  onclick={toggle}
  bind:this={button}
>
  <span id="{uid}-title">Theme</span>
  <span class="current">{current?.title}</span>
  {@render swatch(current?.colors ?? null)}
  <svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true" data-icon="open-list"><path d="m1 1 4 4 4-4" /></svg>
</button>
{#if open}
  <div
    class="list"
    id="{uid}-list"
    role="radiogroup"
    tabindex="-1"
    aria-labelledby="{uid}-title"
    data-own-escape
    bind:this={list}
    {onkeydown}
  >
    {#each themes as { name, title, colors } (name)}
      <label>
        <input
          type="radio"
          name={uid}
          checked={value === name}
          onchange={(event) => {
            session.updateSettings(dark ? { darkTheme: name } : { lightTheme: name });
            event.currentTarget.closest("label")?.scrollIntoView({ block: "nearest" });
          }}
        />
        <span class="name">{title}</span>
        {@render swatch(colors)}
      </label>
    {/each}
  </div>
{/if}

<style>
  .row {
    display: flex;
    gap: 8px;
    align-items: center;
    box-sizing: border-box;
    width: calc(100% + 20px);
    min-height: 34px;
    margin: 8px -10px 0;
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

  .list {
    box-sizing: border-box;
    max-height: 248px;
    margin-top: 4px;
    padding: 4px;
    overflow-y: auto;
    border-radius: calc(9px * var(--md-corners));
    outline: none;
    background: var(--ui-fill);
  }

  label {
    position: relative;
    display: flex;
    gap: 8px;
    align-items: center;
    height: 32px;
    padding: 0 8px;
    border-radius: calc(6px * var(--md-corners));
  }

  label:hover {
    background: var(--ui-fill);
  }

  label:has(:checked) {
    background: var(--ui-fill-hover);
    font-weight: 600;
  }

  label:has(:focus-visible) {
    outline: 2px solid var(--md-accent);
    outline-offset: -2px;
  }

  input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .swatch {
    display: flex;
    flex: none;
    gap: 3px;
    align-items: center;
    padding: 5px 6px;
    border-radius: calc(6px * var(--md-corners));
    background: var(--paper, var(--ui-fill));
    box-shadow: 0 0 0 1px var(--md-line);
  }

  i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent, var(--ui-muted));
  }

  i:nth-child(2) {
    background: var(--keyword, var(--ui-muted));
  }

  i:nth-child(3) {
    background: var(--string, var(--ui-muted));
  }

  @media (prefers-reduced-motion: reduce) {
    svg {
      transition: none;
    }
  }
</style>
