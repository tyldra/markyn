<script lang="ts">
import { isComposing } from "../keys";
import type { Session } from "../session.svelte";

const { session }: { session: Session } = $props();
const { files } = $derived(session);
let naming = $state(false);

async function onkeydown(event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
  if (isComposing(event)) return;
  if (event.key === "Escape") naming = false;
  else if (event.key === "Enter") {
    const name = event.currentTarget.value.trim();
    if (name === "" || (await session.createFile(name))) naming = false;
  }
}
</script>

{#if files.root === null}
  <p>Save this document or open a folder to see its files here.</p>
  <button type="button" class="open" onclick={() => session.run("file.openFolder")}>
    Open Folder…
  </button>
{:else}
  <div class="root">
    <span>{files.root}</span>
    <button type="button" aria-label="New file" title="New file" onclick={() => (naming = !naming)}>
      <svg viewBox="0 0 16 16" aria-hidden="true" data-icon="new-file"><path d="M8 3.5v9M3.5 8h9" /></svg>
    </button>
  </div>
  {#if naming}
    <input
      type="text"
      aria-label="Name of the new file"
      placeholder="Name"
      spellcheck="false"
      {onkeydown}
      onblur={() => (naming = false)}
      {@attach (element) => element.focus()}
    />
  {/if}
  <nav aria-label="Files">
    {#each files.rows as { entry, depth, open } (entry.path)}
      <button
        type="button"
        class="row"
        title={entry.path}
        aria-expanded={entry.folder ? open : undefined}
        aria-current={entry.path === files.current ? "page" : undefined}
        style:padding-left="{8 + depth * 14}px"
        onclick={() =>
          entry.folder ? session.toggleFolder(entry.path) : session.openFile(entry.path)}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" data-icon={entry.folder ? "folder" : "file"}>
          {#if entry.folder}<path d="m6 4.5 3.5 3.5L6 11.5" />{/if}
        </svg>
        <span>{entry.folder ? entry.name : entry.name.replace(/\.(md|markdown|mdown|mkd)$/i, "")}</span>
      </button>
    {:else}
      <p>No Markdown files here yet.</p>
    {/each}
  </nav>
{/if}

<style>
  .root {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 2px 2px 4px 10px;
    color: var(--ui-muted);
    font-size: 12px;
    font-weight: 550;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button {
    border: 0;
    border-radius: calc(7px * var(--md-corners));
    background: none;
    color: var(--ui-muted);
    font: inherit;
  }

  button:hover {
    background: var(--ui-hover);
    color: var(--ui-text);
  }

  .root button {
    display: grid;
    flex: none;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
  }

  .row {
    display: flex;
    gap: 4px;
    align-items: center;
    width: 100%;
    padding: 5px 10px 5px 8px;
    font-size: 13px;
    line-height: 1.4;
    text-align: left;
  }

  .row[aria-expanded] {
    color: var(--ui-text);
  }

  .row[aria-current] {
    background: var(--ui-selected);
    color: var(--ui-selected-text);
    font-weight: 550;
  }

  svg {
    flex: none;
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: calc(1.4 * var(--md-icon-weight));
    transition: rotate 0.12s ease-out;
  }

  [aria-expanded="true"] svg {
    rotate: 90deg;
  }

  input {
    box-sizing: border-box;
    width: 100%;
    margin-bottom: 4px;
    padding: 5px 10px;
    border: 0;
    border-radius: calc(7px * var(--md-corners));
    outline: none;
    background: var(--md-paper);
    box-shadow: inset 0 0 0 1.5px var(--md-accent);
    color: var(--ui-text);
    font: inherit;
    font-size: 13px;
  }

  p {
    margin: 6px 12px 12px;
    color: var(--ui-muted);
    font-size: 13px;
    line-height: 1.5;
  }

  .open {
    margin-left: 12px;
    padding: 5px 12px;
    background: var(--ui-fill);
    color: var(--ui-text);
    font-size: 13px;
    font-weight: 550;
  }

  @media (prefers-reduced-motion: reduce) {
    svg {
      transition: none;
    }
  }
</style>
