<script lang="ts">
import { untrack } from "svelte";
import type { Session } from "../session.svelte";

const { session }: { session: Session } = $props();

let name = $state(untrack(() => session.document.name));
let problem: string | null = $state(null);

async function rename(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  problem = await session.rename(name);
}

/** Only the name is selected, so typing keeps the ending. */
function selectName(input: HTMLInputElement): void {
  input.focus();
  const end = input.value.lastIndexOf(".");
  input.setSelectionRange(0, end > 0 ? end : input.value.length);
}
</script>

<div class="scrim" role="presentation" onmousedown={() => session.closePanel()}>
  <div
    id="rename"
    class="dialog"
    role="dialog"
    aria-label="Rename the file"
    aria-modal="true"
    tabindex="-1"
    onmousedown={(event) => event.stopPropagation()}
  >
    <form onsubmit={rename}>
    <input
      type="text"
      aria-label="New name"
      aria-invalid={problem !== null}
      spellcheck="false"
      autocomplete="off"
      bind:value={name}
      oninput={() => (problem = null)}
      {@attach selectName}
    />
    <div class="row">
      <p role="status">{problem ?? "Return renames, Esc cancels."}</p>
      <button type="submit" disabled={!name.trim() || name === session.document.name}>Rename</button>
    </div>
    </form>
  </div>
</div>

<style>
  .scrim {
    position: fixed;
    z-index: 10;
    inset: 0;
    background: var(--ui-scrim);
  }

  .dialog {
    width: min(440px, calc(100vw - 32px));
    margin: min(16vh, 120px) auto 0;
    overflow: hidden;
    border-radius: calc(14px * var(--md-corners));
    background: var(--ui-raised);
    box-shadow: var(--ui-shadow);
    outline: none;
  }

  input {
    box-sizing: border-box;
    width: 100%;
    padding: 16px 18px 8px;
    border: 0;
    outline: none;
    background: none;
    color: var(--ui-text);
    font: inherit;
    font-size: 16px;
  }

  .row {
    display: flex;
    gap: 16px;
    align-items: center;
    padding: 4px 12px 12px 18px;
  }

  p {
    flex: 1;
    margin: 0;
    color: var(--ui-muted);
    font-size: 12.5px;
    line-height: 1.4;
  }

  button {
    flex: none;
    padding: 6px 14px;
    border: 0;
    border-radius: calc(8px * var(--md-corners));
    background: var(--ui-fill);
    color: var(--ui-text);
    font: inherit;
    font-size: 13px;
    font-weight: 550;
  }

  button:hover:enabled {
    background: var(--ui-fill-hover);
  }

  button:disabled {
    color: var(--ui-muted);
  }
</style>
