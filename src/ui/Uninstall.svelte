<script lang="ts">
import type { UninstallPlan } from "../bridge";
import type { Session } from "../session.svelte";

const { session }: { session: Session } = $props();

/** What is about to go, while the user decides. */
let plan: UninstallPlan | null = $state.raw(null);

async function ask(): Promise<void> {
  plan = await session.uninstallPlan();
}

const short = (path: string) => path.replace(/^(?:\/Users|\/home)\/[^/]+/, "~");
</script>

<section>
  <h2>Uninstall</h2>
  {#if plan}
    <div class="ask" role="group" aria-label="Uninstall Markyn?">
      <h3>Uninstall Markyn?</h3>
      <dl>
        {#if plan.program.kind === "app"}
          <dt>The app, to the Trash</dt>
          <dd>{short(plan.program.path)}</dd>
        {:else if plan.program.kind === "installer"}
          <dt>The app, with its own uninstaller</dt>
          <dd>{plan.program.path}</dd>
        {/if}
        <dt>Your settings, shortcuts, themes, styles and icons</dt>
        <dd>{short(plan.folder)}</dd>
        <dt>What the system keeps for Markyn</dt>
        <dd>Caches and preferences</dd>
      </dl>
      <p>
        Your documents and their pictures stay where they are.
        {#if plan.program.kind === "other"}
          So does the program itself, as a build put it there: {short(plan.program.path)}
        {/if}
      </p>
      {#if plan.program.command}
        <p>Your package manager removes the app itself. Run this afterwards:</p>
        <p><code>{plan.program.command}</code></p>
      {/if}
      <div class="actions">
        <button
          type="button"
          class="remove"
          onclick={() => session.uninstall()}
          {@attach (element) => element.scrollIntoView({ block: "nearest" })}>Uninstall and quit</button
        >
        <button type="button" onclick={() => (plan = null)} {@attach (element) => element.focus()}
          >Keep Markyn</button
        >
      </div>
    </div>
  {:else}
    <button type="button" onclick={ask}>Uninstall Markyn…</button>
    <p>Removes the app and everything it added. You see the list first.</p>
  {/if}
</section>

<style>
  section {
    margin-top: 32px;
  }

  h2,
  h3 {
    margin: 0 0 12px;
    font-size: 13.5px;
    font-weight: 620;
  }

  h3 {
    font-size: 15px;
  }

  .ask {
    padding: 18px 20px 20px;
    border: var(--md-line-width) solid var(--md-line);
    border-radius: calc(12px * var(--md-corners));
  }

  dl {
    margin: 0;
  }

  dt {
    margin-top: 10px;
  }

  dd {
    margin: 2px 0 0;
    color: var(--ui-muted);
    font-size: 12.5px;
    overflow-wrap: anywhere;
  }

  p {
    max-width: 58ch;
    margin: 8px 0 0;
    color: var(--ui-muted);
    font-size: 12.5px;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .ask p {
    margin-top: 14px;
  }

  code {
    font-family: var(--md-code-font);
    font-size: 12px;
    user-select: text;
    -webkit-user-select: text;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 16px;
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

  .remove,
  .remove:hover {
    background: #c43c35;
    color: #fff;
  }
</style>
