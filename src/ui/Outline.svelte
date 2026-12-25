<script lang="ts">
import type { Session } from "../session.svelte";

const { session }: { session: Session } = $props();
const base = $derived(Math.min(6, ...session.headings.map((heading) => heading.level)));
const current = $derived(
  session.headings.findLast((heading) => heading.from <= session.topPosition) ??
    session.headings[0],
);
</script>

<nav aria-label="Outline">
  {#each session.headings as heading (heading.from)}
    <button
      type="button"
      aria-current={heading === current ? "location" : undefined}
      style:padding-left="{10 + (heading.level - base) * 14}px"
      onclick={() => session.goTo(heading)}>{heading.text}</button
    >
  {:else}
    <p>Headings you write appear here.</p>
  {/each}
</nav>

<style>
  button {
    display: block;
    width: 100%;
    padding: 5px 10px;
    overflow: hidden;
    border: 0;
    border-radius: calc(7px * var(--md-corners));
    background: none;
    color: var(--ui-muted);
    font-size: 13px;
    line-height: 1.4;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button:hover {
    background: var(--ui-hover);
    color: var(--ui-text);
  }

  button[aria-current] {
    color: var(--ui-selected-text);
    font-weight: 550;
  }

  p {
    margin: 6px 12px;
    color: var(--ui-muted);
    font-size: 13px;
    line-height: 1.5;
  }
</style>
