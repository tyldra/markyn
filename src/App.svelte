<script lang="ts">
import type { Session } from "./session.svelte";
import Look from "./ui/Look.svelte";
import Palette from "./ui/Palette.svelte";
import Rename from "./ui/Rename.svelte";
import Settings from "./ui/Settings.svelte";
import Sidebar from "./ui/Sidebar.svelte";
import TitleBar from "./ui/TitleBar.svelte";
import UpdateOffer from "./ui/UpdateOffer.svelte";

const { session }: { session: Session } = $props();
const attachEditor = (element: HTMLElement) => session.attach(element);
</script>

<svelte:window onkeydowncapture={(event) => session.handleKey(event)} />
<svelte:head>
  <title>{session.document.name}</title>
</svelte:head>

<TitleBar {session} />

<!-- Always here, as a screen reader only speaks of changes in a region it already knows. -->
<div class="notices" role="status">
  {#if session.notice}
    <div id="notice" class="notice" inert={session.covered}>
      <span>{session.notice.text}</span>
      {#each session.notice.actions as action (action.title)}
        <button type="button" onclick={() => action.run()}>{action.title}</button>
      {/each}
      <button type="button" class="quiet" onclick={() => (session.notice = null)}
        >{session.notice.close ?? "Dismiss"}</button
      >
    </div>
  {/if}
</div>

<div class="workspace" inert={session.covered}>
  <div class="document" inert={session.page !== null}>
    {#if session.sidebar}
      <Sidebar {session} />
    {/if}
    <main {@attach attachEditor}></main>
    {#if session.panel === "look"}
      <Look {session} />
    {/if}
  </div>
  {#if session.page === "settings"}
    <Settings {session} />
  {/if}
</div>

{#if session.panel === "palette" || session.panel === "files" || session.panel === "recent"}
  {#key session.panel}
    <Palette {session} />
  {/key}
{:else if session.panel === "rename"}
  <Rename {session} />
{/if}

{#if session.news}
  <UpdateOffer {session} news={session.news} />
{:else if session.offer}
  <UpdateOffer {session} />
{/if}

<style>
  .workspace {
    position: relative;
    flex: 1;
    min-height: 0;
  }

  .document {
    display: flex;
    height: 100%;
  }

  main {
    flex: 1;
    min-width: 0;
  }

  .notices {
    display: flex;
    justify-content: center;
  }

  .notice {
    display: flex;
    gap: 12px;
    align-items: center;
    max-width: min(680px, calc(100vw - 32px));
    margin-block: 2px 8px;
    padding: 8px 8px 8px 14px;
    border-radius: calc(10px * var(--md-corners));
    background: var(--ui-raised);
    box-shadow: var(--ui-shadow);
    color: var(--ui-text);
    font-size: 13px;
    line-height: 1.4;
  }

  .notice span {
    flex: 1;
  }

  button {
    flex: none;
    padding: 4px 10px;
    border: 0;
    border-radius: calc(6px * var(--md-corners));
    background: var(--ui-fill);
    color: var(--ui-text);
    font: inherit;
    font-weight: 550;
  }

  button:hover {
    background: var(--ui-fill-hover);
  }

  .quiet {
    background: none;
    color: var(--ui-muted);
    font-weight: 450;
  }
</style>
