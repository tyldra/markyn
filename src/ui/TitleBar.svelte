<script lang="ts">
import { displayKey } from "../keys";
import type { Session } from "../session.svelte";

const { session }: { session: Session } = $props();
const count = (number: number, unit: string) =>
  `${number.toLocaleString()} ${unit}${number === 1 ? "" : "s"}`;
const hint = (title: string, id: string, key: string) =>
  `${title} (${displayKey(session.keyFor(id, key), session.mac)})`;
</script>

<header id="title-bar" data-tauri-drag-region inert={session.covered}>
{#if session.page}
  <div class="name" data-tauri-drag-region>
    <span class="file">Settings</span>
  </div>
  <button
    type="button"
    class="leave"
    onclick={() => session.closePanel()}>Done</button>
{:else}
  <button
    type="button"
    aria-label="Sidebar"
    aria-pressed={session.sidebar !== null}
    title="Files and outline"
    onclick={() => session.toggleSidebar()}
  >
    <svg viewBox="0 0 16 16" aria-hidden="true" data-icon="sidebar"><path d="M2.5 4h11M5.5 8h8M5.5 12h8" /></svg>
  </button>

  <div class="name" data-tauri-drag-region>
    <span class="file">{session.document.name}</span>
    {#if session.dirty}<span class="dot" role="img" aria-label="Unsaved changes"></span>{/if}
  </div>

  <span class="counts">
    {#if session.source}<span>Source</span>{/if}
    <span>{count(session.lines, "line")}</span>
    <span>{count(session.words, "word")}</span>
  </span>
  <button
    type="button"
    aria-label="Find"
    title={hint("Find", "edit.find", "Mod-f")}
    onclick={() => session.run("edit.find")}
  >
    <svg viewBox="0 0 16 16" aria-hidden="true" data-icon="find"
      ><circle cx="7" cy="7" r="4.25" /><path d="m10.2 10.2 3.3 3.3" /></svg
    >
  </button>
  <button
    type="button"
    aria-label="Commands"
    title={hint("Commands", "app.palette", "Mod-Shift-p")}
    onclick={() => session.run("app.palette")}
  >
    <svg viewBox="0 0 16 16" aria-hidden="true" data-icon="commands"
      ><path d="m3.5 4.5 3.5 3.5-3.5 3.5M8.5 11.5h4" /></svg
    >
  </button>
  <button
    type="button"
    aria-label="Look"
    aria-pressed={session.panel === "look"}
    title="Look"
    onclick={() => session.run("app.look")}
  >
    <svg viewBox="0 0 16 16" aria-hidden="true" data-icon="look"
      ><path d="M2.5 5h6M12 5h1.5M2.5 11H4M7.5 11h6" /><circle cx="10.25" cy="5" r="1.75" /><circle
        cx="5.75"
        cy="11"
        r="1.75"
      /></svg
    >
  </button>
{/if}
</header>

<style>
  header {
    position: relative;
    display: flex;
    flex: none;
    gap: 2px;
    align-items: center;
    height: 44px;
    background: var(--ui-title-bar);
    padding-inline: 10px;
    user-select: none;
    -webkit-user-select: none;
  }

  /* Room for the close, minimize and zoom buttons. */
  :global([data-platform="macos"]) header {
    padding-left: 84px;
  }

  .name {
    position: absolute;
    left: 50%;
    display: flex;
    gap: 7px;
    align-items: center;
    max-width: 36%;
    translate: -50% 0;
    color: var(--ui-muted);
    font-size: 13px;
    font-weight: 500;
  }

  .file {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: none;
  }

  .dot {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--md-accent);
  }

  .counts {
    display: flex;
    margin-left: auto;
    margin-right: 8px;
    color: var(--ui-muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
  }

  .counts span + span::before {
    margin-inline: 6px;
    content: "·";
  }

  button {
    display: grid;
    place-items: center;
    width: 30px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: calc(7px * var(--md-corners));
    background: none;
    color: var(--ui-muted);
  }

  button:hover,
  button[aria-pressed="true"] {
    background: var(--ui-fill);
    color: var(--ui-text);
  }

  .leave {
    width: auto;
    margin-left: auto;
    padding-inline: 12px;
    font-size: 13px;
    font-weight: 550;
  }

  svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: calc(1.4 * var(--md-icon-weight));
    stroke-linecap: round;
  }

  @media (max-width: 680px) {
    .counts {
      visibility: hidden;
    }
  }
</style>
