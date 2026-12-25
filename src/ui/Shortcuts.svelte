<script lang="ts">
import {
  type Command,
  commands,
  displayKey,
  isFreeToUse,
  keyText,
  sameKey,
  systemCommands,
} from "../keys";
import type { Session } from "../session.svelte";

const { session }: { session: Session } = $props();

let query = $state("");
/** The command whose next key press becomes its shortcut. */
let recording: string | null = $state(null);
let hint: string | null = $state(null);
let conflict: { id: string; key: string; owner: Command } | null = $state.raw(null);

const title = (command: Command) => command.title.replace(/…$/, "");
const shortcut = (command: Command) => session.keyFor(command.id, command.key);
const changed = (id: string) => Object.hasOwn(session.config.keymap, id);
const show = (key: string) => displayKey(key, session.mac);

const groups = $derived.by(() => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const menus = new Map<string, Command[]>();
  for (const command of commands) {
    if (systemCommands.has(command.id)) continue;
    const text = `${title(command)} ${show(shortcut(command))}`.toLowerCase();
    if (!words.every((word) => text.includes(word))) continue;
    menus.set(command.menu, [...(menus.get(command.menu) ?? []), command]);
  }
  return [...menus];
});

function stop(): void {
  recording = null;
  hint = null;
  session.recorder = null;
}

function record(command: Command): void {
  conflict = null;
  recording = command.id;
  hint = null;
  session.recorder = (press) => pressed(command, press);
}

function pressed(command: Command, press: KeyboardEvent | string): void {
  let key: string | null;
  if (typeof press === "string") {
    const owner = commands.find(({ id }) => id === press);
    key = owner ? shortcut(owner) : null;
  } else if (press.key === "Escape" || press.key === "Tab") {
    stop();
    return;
  } else if (press.key === "Backspace" && !press.metaKey && !press.ctrlKey) {
    stop();
    assign(command, "");
    return;
  } else key = keyText(press, session.mac);
  if (!key) return;
  if (!isFreeToUse(key)) {
    hint = session.mac ? "Add ⌘ or ⌃ to it" : "Add Ctrl to it";
    return;
  }
  stop();
  const owner = commands.find(
    (other) => other.id !== command.id && sameKey(shortcut(other), key, session.mac),
  );
  if (!owner) assign(command, key);
  else conflict = { id: command.id, key, owner };
}

/** What to write for a command: nothing when the key is its own. */
const written = (command: Command, key: string) => (key === command.key ? null : key);

function assign(command: Command, key: string): void {
  session.updateKeymap({ [command.id]: written(command, key) });
}

function replace(command: Command): void {
  if (!conflict) return;
  const { key, owner } = conflict;
  session.updateKeymap({
    [command.id]: written(command, key),
    [owner.id]: written(owner, ""),
  });
  conflict = null;
}

function reset(command: Command): void {
  conflict = null;
  const owner = commands.find(
    (other) => other.id !== command.id && sameKey(shortcut(other), command.key, session.mac),
  );
  if (owner) conflict = { id: command.id, key: command.key, owner };
  else session.updateKeymap({ [command.id]: null });
}

function resetAll(): void {
  conflict = null;
  session.updateKeymap(
    Object.fromEntries(Object.keys(session.config.keymap).map((id) => [id, null])),
  );
}

$effect(() => stop);
</script>

<div class="bar">
  <input
    type="search"
    aria-label="Find a shortcut"
    placeholder="Find a shortcut"
    spellcheck="false"
    autocomplete="off"
    bind:value={query}
  />
  {#if Object.keys(session.config.keymap).length > 0}
    <button type="button" class="action" onclick={resetAll}>Reset all</button>
  {/if}
</div>

{#each groups as [menu, commands] (menu)}
  <h2>{menu}</h2>
  <ul>
    {#each commands as command (command.id)}
      {const key = $derived(shortcut(command))}
      <li>
        <div class="row">
          <span class="name">{title(command)}</span>
          {#if changed(command.id) && recording !== command.id}
            <button
              type="button"
              class="reset"
              aria-label="Reset the shortcut of {title(command)}"
              onclick={() => reset(command)}>Reset</button
            >
          {/if}
          <button
            type="button"
            class={["key", { recording: recording === command.id, none: !key }]}
            aria-label="{title(command)}: {key ? show(key) : 'no shortcut'}. Change"
            onclick={(event) => {
              // WebKit does not focus a clicked button, and losing focus ends the recording.
              event.currentTarget.focus();
              if (recording === command.id) stop();
              else record(command);
            }}
            onblur={() => recording === command.id && stop()}
          >
            {recording === command.id ? (hint ?? "Press the keys") : key ? show(key) : "Add"}
          </button>
        </div>
        {#if conflict?.id === command.id}
          <div
            class="conflict"
            role="alert"
            {@attach (element) => element.scrollIntoView({ block: "nearest" })}
          >
            <span>{show(conflict.key)} belongs to “{title(conflict.owner)}”.</span>
            <button type="button" class="action" onclick={() => replace(command)}>Use it here</button>
            <button type="button" class="action quiet" onclick={() => (conflict = null)}>Cancel</button>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
{:else}
  <p>Nothing matches “{query}”.</p>
{/each}

<style>
  .bar {
    position: sticky;
    z-index: 1;
    top: 0;
    display: flex;
    gap: 8px;
    margin-inline: -4px;
    padding: 4px 4px 12px;
    background: var(--md-paper);
  }

  input {
    flex: 1;
    box-sizing: border-box;
    min-width: 0;
    height: 34px;
    padding: 0 12px;
    border: 0;
    border-radius: calc(8px * var(--md-corners));
    outline-offset: 0;
    background: var(--ui-fill);
    color: var(--ui-text);
    font: inherit;
    appearance: none;
    -webkit-appearance: none;
  }

  input::placeholder {
    color: var(--ui-muted);
  }

  h2 {
    margin: 18px 0 4px;
    font-size: 13px;
    font-weight: 620;
  }

  ul {
    margin: 0 0 26px;
    padding: 0;
    list-style: none;
  }

  li + li {
    border-top: var(--md-line-width) solid var(--md-line);
  }

  li {
    /* Clear of the search field, which stays at the top. */
    scroll-margin-top: 60px;
  }

  .row {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: 40px;
  }

  .name {
    flex: 1;
  }

  button {
    border: 0;
    border-radius: calc(7px * var(--md-corners));
    background: var(--ui-fill);
    color: var(--ui-text);
    font: inherit;
  }

  button:hover {
    background: var(--ui-fill-hover);
  }

  .key {
    min-width: 58px;
    height: 26px;
    padding: 0 10px;
    font-size: 12.5px;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.04em;
  }

  .none {
    background: none;
    color: var(--ui-muted);
    font-weight: 450;
    letter-spacing: 0;
  }

  .key.recording {
    background: color-mix(in srgb, var(--md-accent) 16%, transparent);
    box-shadow: 0 0 0 1.5px var(--md-accent);
    color: var(--md-accent-text);
    font-weight: 550;
    letter-spacing: 0;
  }

  .reset {
    height: 26px;
    padding: 0 8px;
    background: none;
    color: var(--ui-muted);
    font-size: 12.5px;
  }

  .action {
    flex: none;
    padding: 5px 12px;
    font-weight: 550;
  }

  .quiet {
    background: none;
    color: var(--ui-muted);
    font-weight: 450;
  }

  .conflict {
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 0 0 10px;
    color: var(--ui-muted);
    font-size: 12.5px;
  }

  .conflict span {
    flex: 1;
  }

  p {
    color: var(--ui-muted);
  }
</style>
