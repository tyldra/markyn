<script lang="ts">
import type { Session } from "../session.svelte";
import Files from "./Files.svelte";
import Outline from "./Outline.svelte";

const { session }: { session: Session } = $props();
const views = [
  { id: "files", title: "Files" },
  { id: "outline", title: "Outline" },
] as const;
</script>

<aside id="sidebar" aria-label="Sidebar">
  <div class="views">
    {#each views as { id, title } (id)}
      <button
        type="button"
        aria-pressed={session.sidebar === id}
        onclick={() => session.showSidebar(id)}>{title}</button
      >
    {/each}
  </div>
  <div class="content">
    {#if session.sidebar === "files"}
      <Files {session} />
    {:else}
      <Outline {session} />
    {/if}
  </div>
</aside>

<style>
  aside {
    display: flex;
    flex: none;
    flex-direction: column;
    box-sizing: border-box;
    width: 240px;
    background: var(--ui-side);
    border-right: var(--md-line-width) solid var(--md-line);
  }

  .views {
    display: flex;
    gap: 2px;
    padding: 4px 10px 8px;
  }

  .views button {
    padding: 3px 10px;
    border: 0;
    border-radius: calc(7px * var(--md-corners));
    background: none;
    color: var(--ui-muted);
    font: inherit;
    font-size: 12.5px;
    font-weight: 550;
  }

  .views button:hover {
    color: var(--ui-text);
  }

  .views button[aria-pressed="true"] {
    background: var(--ui-fill);
    color: var(--ui-text);
  }

  .content {
    flex: 1;
    min-height: 0;
    padding: 0 10px 24px;
    overflow-y: auto;
  }

  @media (max-width: 720px) {
    aside {
      position: absolute;
      z-index: 5;
      top: 0;
      bottom: 0;
      border: 0;
      box-shadow: var(--ui-shadow);
    }
  }
</style>
