<script lang="ts">
import { tick } from "svelte";
import { commands, displayKey, isComposing, systemCommands } from "../keys";
import type { Session } from "../session.svelte";
import { builtInThemes } from "../themes";

const { session }: { session: Session } = $props();
const listId = $props.id();

interface Item {
  readonly id: string;
  readonly title: string;
  readonly key: string;
  run(): void;
}

let query = $state("");
let selected = $state(0);
let list: HTMLElement | undefined = $state();

const byFile = $derived(session.panel !== "palette");
const label = $derived(
  session.panel === "files"
    ? "Find a file"
    : session.panel === "recent"
      ? "Find a recent file or folder"
      : "Find a command",
);
const MOST_SHOWN = 100;

const recentItems: Item[] = $derived(
  session.recent.map(({ path, name, place, folder }) => ({
    id: path,
    title: folder ? `${name}/` : name,
    key: place,
    run: () => session.openRecent(path),
  })),
);
const folderItems: Item[] = $derived(
  session.fileNames.map((path) => {
    const cut = path.lastIndexOf("/");
    return {
      id: path,
      title: path.slice(cut + 1),
      key: path.slice(0, Math.max(0, cut)),
      run: () => session.openFile(path),
    };
  }),
);
const commandItems: Item[] = $derived([
  ...commands
    .filter((command) => !systemCommands.has(command.id) && command.id !== "app.palette")
    .map((command) => ({
      id: command.id,
      title: `${command.id !== "file.exportAgain" && command.menu === "Export" ? "Export: " : ""}${command.title.replace(/…$/, "")}`,
      key: displayKey(session.keyFor(command.id, command.key), session.mac),
      run: () => session.run(command.id),
    })),
  ...[
    ...builtInThemes.filter(({ dark }) => dark === session.dark),
    ...session.config.userThemes.map((name) => ({ name, title: name })),
  ].map(({ name, title }) => ({
    id: `theme:${name}`,
    title: `Theme: ${title}`,
    key: "",
    run: () => session.updateSettings(session.dark ? { darkTheme: name } : { lightTheme: name }),
  })),
]);
const found = $derived.by(() => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (text: string) => words.every((word) => text.toLowerCase().includes(word));
  if (!byFile) return commandItems.filter(({ title }) => has(title));
  // A match in the name comes before one in the folder.
  const fileItems = session.panel === "recent" ? recentItems : folderItems;
  const named = fileItems.filter(({ title }) => has(title));
  const others = fileItems.filter(({ id, title }) => !has(title) && has(id));
  return [...named, ...others].slice(0, MOST_SHOWN);
});

function choose(item: Item | undefined): void {
  if (!item) return;
  session.closePanel();
  item.run();
}

async function move(step: number): Promise<void> {
  if (found.length === 0) return;
  selected = (selected + step + found.length) % found.length;
  await tick();
  list?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
}

function onkeydown(event: KeyboardEvent): void {
  if (isComposing(event)) return;
  if (event.key === "ArrowDown") void move(1);
  else if (event.key === "ArrowUp") void move(-1);
  else if (event.key === "Enter") choose(found[selected]);
  else if (event.key !== "Tab") return;
  event.preventDefault();
}
</script>

<div class="scrim" role="presentation" onmousedown={() => session.closePanel()}>
  <div
    id="palette"
    class="palette"
    role="dialog"
    aria-label={byFile ? "Files" : "Commands"}
    aria-modal="true"
    tabindex="-1"
    onmousedown={(event) => event.stopPropagation()}
  >
    <input
      type="text"
      role="combobox"
      aria-label={label}
      aria-expanded="true"
      aria-controls={listId}
      aria-activedescendant={found[selected] ? `${listId}-${selected}` : undefined}
      placeholder={label}
      spellcheck="false"
      autocomplete="off"
      bind:value={query}
      oninput={() => (selected = 0)}
      {onkeydown}
      {@attach (element) => element.focus()}
    />
    <div class="list" role="listbox" id={listId} aria-label={byFile ? "Files" : "Commands"} bind:this={list}>
      {#each found as item, index (item.id)}
        <div
          role="option"
          tabindex="-1"
          id="{listId}-{index}"
          aria-selected={index === selected}
          onpointermove={() => (selected = index)}
          onclick={() => choose(item)}
          onkeydown={() => {}}
        >
          <span>{item.title}</span>
          <kbd>{item.key}</kbd>
        </div>
      {:else}
        <p>{#if query}Nothing matches “{query}”.{:else}{session.panel === "recent" ? "Nothing else was opened lately." : "No Markdown files here yet."}{/if}</p>
      {/each}
    </div>
  </div>
</div>

<style>
  .scrim {
    position: fixed;
    z-index: 10;
    inset: 0;
    background: var(--ui-scrim);
  }

  .palette {
    width: min(520px, calc(100vw - 32px));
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
    padding: 15px 18px 13px;
    border: 0;
    outline: none;
    background: none;
    color: var(--ui-text);
    font: inherit;
    font-size: 16px;
  }

  input::placeholder {
    color: var(--ui-muted);
  }

  .list {
    max-height: min(360px, 50vh);
    padding: 0 6px 6px;
    overflow-y: auto;
  }

  [role="option"] {
    display: flex;
    gap: 16px;
    justify-content: space-between;
    padding: 8px 12px;
    border-radius: calc(8px * var(--md-corners));
    color: var(--ui-text);
    font-size: 14px;
    line-height: 1.4;
  }

  [aria-selected="true"] {
    background: var(--ui-fill);
  }

  kbd {
    color: var(--ui-muted);
    font: inherit;
    font-size: 13px;
    letter-spacing: 0.04em;
  }

  p {
    margin: 10px 12px 14px;
    color: var(--ui-muted);
    font-size: 14px;
  }
</style>
