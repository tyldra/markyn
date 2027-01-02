<script lang="ts">
import icon from "../../src-tauri/icons/128x128@2x.png";
import { firstSentence } from "../changelog";
import type { Session } from "../session.svelte";
import { type News, releasePage } from "../updates";

/** With news, it says what this version brought instead of offering the next one. */
const { session, news }: { session: Session; news?: News } = $props();
const state = $derived(session.update);
const version = $derived("version" in state ? state.version : null);
const working = $derived(state.kind === "downloading" || state.kind === "installing");

const title = $derived.by(() => {
  if (news) return `What’s new in Markyn ${session.version}`;
  if (working) return "Updating Markyn";
  return state.kind === "failed" ? "Markyn was not updated" : "A new Markyn is here";
});
const summary = $derived.by(() => {
  if (news) return `Updated from ${news.from}`;
  if (working) return `Version ${version}`;
  if (state.kind === "failed") return `You still have ${session.version}. Nothing was changed.`;
  return `Version ${version}. You have ${session.version}.`;
});

/** Focus goes to the dialog, not to a button, so that a key already on its way presses none. */
function show(dialog: HTMLDialogElement): void {
  dialog.showModal();
  dialog.focus();
}

function cancel(event: Event): void {
  event.preventDefault();
  if (news) session.closeNews();
  else if (state.kind === "downloading") session.cancelUpdate();
  else if (state.kind !== "installing") session.postponeUpdate();
}
</script>

{#snippet changes(lines: readonly string[])}
  {#if lines.length > 0}
    <ul>
      {#each lines as line, index (index)}
        <li>{line}</li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet everything(version: string)}
  <button type="button" class="link" onclick={() => session.openLink(releasePage(version))}
    >Everything that’s new</button
  >
{/snippet}

<dialog
  id="update"
  tabindex="-1"
  aria-labelledby="update-title"
  oncancel={cancel}
  {@attach show}
>
  <header>
    <img src={icon} alt="" />
    <div>
      <h2 id="update-title">{title}</h2>
      <p>{summary}</p>
    </div>
  </header>
  {#if news}
    {#if news.notes?.action}
      <p class="reason"><strong>Action needed.</strong> {news.notes.action}</p>
    {/if}
    {#if news.notes?.summary}
      <p class="reason">{news.notes.summary}</p>
    {/if}
    {@render changes(news.notes?.changes.slice(0, 6) ?? [])}
    {@render everything(session.version)}
    <footer>
      <button type="button" class="main" onclick={() => session.closeNews()}>Continue</button>
    </footer>
  {:else if working}
    <progress
      max="100"
      value={state.kind === "downloading" ? (state.percent ?? undefined) : undefined}
      aria-label="Progress"
    ></progress>
    <p class="small" role="status">
      {#if state.kind === "installing"}
        Your system may ask for your password.
      {:else if state.kind === "downloading" && state.percent !== null}
        Downloading, {state.percent}%.
      {:else}
        Downloading…
      {/if}
      Markyn then restarts and opens your documents again.
    </p>
    {#if state.kind === "downloading"}
      <footer>
        <button type="button" onclick={() => session.cancelUpdate()}>Cancel</button>
      </footer>
    {/if}
  {:else if state.kind === "failed"}
    <p class="reason" role="alert">{state.reason}</p>
    <footer>
      <button type="button" onclick={() => session.postponeUpdate()}>Later</button>
      <button type="button" class="main" onclick={() => session.installUpdate()}>Try Again</button>
    </footer>
  {:else if state.kind === "available" || state.kind === "ready"}
    {@render changes(state.notes.map(firstSentence))}
    {@render everything(state.version)}
    {#if state.kind === "available" && state.way === "package"}
      <p class="small">Your system asks for your password, as it does for every package.</p>
    {/if}
    <footer>
      <button type="button" class="quiet" onclick={() => session.skipUpdate(state.version)}
        >Skip This Version</button
      >
      <button type="button" onclick={() => session.postponeUpdate()}>Later</button>
      {#if state.kind === "available" && state.way === "page"}
        <button
          type="button"
          class="main"
          onclick={() => {
            session.openLink(releasePage(state.version));
            session.postponeUpdate();
          }}>Get It</button
        >
      {:else}
        <button type="button" class="main" onclick={() => session.installUpdate()}
          >Update and Restart</button
        >
      {/if}
    </footer>
  {/if}
</dialog>

<style>
  dialog {
    box-sizing: border-box;
    width: min(440px, calc(100vw - 32px));
    max-height: calc(100vh - 32px);
    padding: 24px;
    overflow: auto;
    border: 0;
    border-radius: calc(16px * var(--md-corners));
    outline: none;
    background: var(--ui-raised);
    box-shadow: var(--ui-shadow);
    color: var(--ui-text);
    font-size: 13.5px;
    line-height: 1.5;
  }

  dialog::backdrop {
    background: var(--ui-scrim);
  }

  @media (prefers-reduced-motion: no-preference) {
    dialog,
    dialog::backdrop {
      animation: appear 0.18s cubic-bezier(0.2, 0.8, 0.3, 1);
    }
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }

  header {
    display: flex;
    gap: 14px;
    align-items: center;
  }

  img {
    width: 52px;
    height: 52px;
    margin: -2px;
  }

  h2 {
    margin: 0;
    font-size: 17px;
    font-weight: 620;
    letter-spacing: -0.01em;
    line-height: 1.3;
  }

  p {
    margin: 2px 0 0;
    color: var(--ui-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  ul {
    margin: 18px 0 0;
    padding: 0 0 0 18px;
  }

  li + li {
    margin-top: 6px;
  }

  li::marker {
    color: var(--md-accent);
  }

  .small {
    margin-top: 12px;
    font-size: 12.5px;
  }

  .reason {
    margin-top: 18px;
    color: var(--ui-text);
  }

  progress {
    display: block;
    width: 100%;
    height: 6px;
    margin-top: 22px;
    overflow: hidden;
    border: 0;
    border-radius: 3px;
    background: var(--ui-fill);
    appearance: none;
    -webkit-appearance: none;
  }

  progress::-webkit-progress-bar {
    background: var(--ui-fill);
  }

  progress::-webkit-progress-value {
    border-radius: 3px;
    background: var(--md-accent);
  }

  /* Without a size there is nothing to measure, so the bar only breathes. */
  progress:indeterminate {
    background: var(--md-accent);
    opacity: 0.35;
  }

  progress:indeterminate::-webkit-progress-bar {
    background: var(--md-accent);
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: flex-end;
    align-items: center;
    margin-top: 22px;
  }

  button {
    padding: 8px 14px;
    border: 0;
    border-radius: calc(8px * var(--md-corners));
    background: var(--ui-fill);
    color: var(--ui-text);
    font: inherit;
    font-weight: 550;
  }

  button:hover {
    background: var(--ui-fill-hover);
  }

  .quiet {
    margin: 0 auto 0 -14px;
    background: none;
    color: var(--ui-muted);
    font-weight: 450;
  }

  .link,
  .link:hover {
    margin: 10px 0 0 18px;
    padding: 0;
    background: none;
    color: var(--md-accent-text);
  }

  .link:hover {
    text-decoration: underline;
  }

  .main,
  .main:hover {
    background: var(--md-text);
    color: var(--md-paper);
  }
</style>
