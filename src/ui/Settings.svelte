<script lang="ts">
import { onDestroy, untrack } from "svelte";
import icon from "../../src-tauri/icons/128x128@2x.png";
import type { Settings } from "../config";
import type { Session, SettingsSection } from "../session.svelte";
import { describeUpdate, releasePage } from "../updates";
import { appearances, symbols } from "./choices";
import Fonts from "./Fonts.svelte";
import PageSliders from "./PageSliders.svelte";
import Segments from "./Segments.svelte";
import Shortcuts from "./Shortcuts.svelte";
import Slider from "./Slider.svelte";
import Switch from "./Switch.svelte";
import ThemePicker from "./ThemePicker.svelte";
import Uninstall from "./Uninstall.svelte";

const { session }: { session: Session } = $props();
const uid = $props.id();
const settings = $derived(session.config.settings);
const update = (patch: Partial<Settings>) => session.updateSettings(patch);

const sections = [
  { id: "appearance", title: "Appearance" },
  { id: "editing", title: "Editing" },
  { id: "files", title: "Files" },
  { id: "shortcuts", title: "Shortcuts" },
  { id: "styles", title: "Your own styles" },
  { id: "about", title: "About" },
] as const;
const shapeSliders = [
  { key: "lineThickness", title: "Line thickness", min: 0, max: 4, step: 0.5, unit: " px" },
  { key: "corners", title: "Round corners", min: 0, max: 200, step: 10, unit: "%" },
  { key: "iconThickness", title: "Icon thickness", min: 50, max: 200, step: 10, unit: "%" },
] as const;
const section = $derived(session.settingsSection);
const newest = $derived(session.update);
/** The one in use now comes first, and stays there while others are tried. */
const themeOrder = untrack(() => (session.dark ? [true, false] : [false, true]));
onDestroy(() => {
  session.endTrial();
  session.settingsSection = "appearance";
});
let content: HTMLElement | undefined = $state();

function open(id: SettingsSection): void {
  session.endTrial();
  session.settingsSection = id;
  content?.scrollTo(0, 0);
}
</script>

<div id="settings" class="settings" role="region" aria-label="Settings">
  <nav aria-label="Settings">
    {#each sections as { id, title } (id)}
      <button
        type="button"
        aria-current={section === id ? "page" : undefined}
        onclick={() => open(id)}
        {@attach (element) => {
          if (untrack(() => section === id)) element.focus({ focusVisible: false } as FocusOptions);
        }}>{title}</button
      >
    {/each}
  </nav>

  <div class="content" bind:this={content}>
    <div class="column">
      <h1>{sections.find(({ id }) => id === section)?.title}</h1>

      {#if section === "appearance"}
        <section>
          <div class="row">
            <h2 id="{uid}-appearance">Light or dark</h2>
            <Segments
              labelledby="{uid}-appearance"
              options={appearances}
              value={settings.appearance}
              onchoose={(appearance) => update({ appearance })}
            />
          </div>
          <p class="note">Auto follows your computer.</p>
        </section>
        {#each themeOrder as dark (dark)}
          <section>
            <div class="row theme">
              <h2 id="{uid}-theme-{dark}">Theme when {dark ? "dark" : "light"}</h2>
              <span class="trial" role="status">
                {#if session.trial === dark}
                  {dark ? "Light" : "Dark"} comes back when you are done.
                {/if}
              </span>
            </div>
            <ThemePicker {session} {dark} labelledby="{uid}-theme-{dark}" />
          </section>
        {/each}
        <section>
          <h2>Fonts</h2>
          <Fonts {session} />
        </section>
        <section>
          <h2>Page</h2>
          <PageSliders {session} />
        </section>
        <section>
          <h2>Lines, corners and icons</h2>
          {#each shapeSliders as { key, ...slider } (key)}
            <Slider
              {...slider}
              value={settings[key]}
              onchange={(value) => update({ [key]: value })}
            />
          {/each}
        </section>
      {:else if section === "editing"}
        <section>
          <div class="row">
            <h2 id="{uid}-symbols">Show Markdown symbols</h2>
            <Segments
              labelledby="{uid}-symbols"
              options={symbols}
              value={settings.showSymbols}
              onchoose={(showSymbols) => update({ showSymbols })}
            />
          </div>
          <p class="note">Where you are typing. Everywhere else they stay hidden.</p>
        </section>
        <section class="list">
          <Switch
            title="Line numbers"
            checked={settings.lineNumbers}
            onchange={(lineNumbers) => update({ lineNumbers })}
          />
          <Switch
            title="Check spelling"
            note="Uses your computer's own dictionary."
            checked={settings.spellcheck}
            onchange={(spellcheck) => update({ spellcheck })}
          />
        </section>
        <section>
          <Slider
            title="Spaces in a tab"
            min={1}
            max={8}
            step={1}
            value={settings.tabSize}
            onchange={(tabSize) => update({ tabSize })}
          />
        </section>
      {:else if section === "files"}
        <section class="list">
          <Switch
            title="Save automatically"
            note="A moment after you stop typing, once a document has a file."
            checked={settings.autosave}
            onchange={(autosave) => update({ autosave })}
          />
          <Switch
            title="Show .txt files in folders"
            note="Beside the Markdown ones, in the sidebar and Open Quickly."
            checked={settings.textFiles}
            onchange={(textFiles) => update({ textFiles })}
          />
        </section>
        <section>
          <button type="button" class="action" onclick={() => session.clearRecent()}
            >Clear recent files</button
          >
          <p class="note">Empties the Open Recent list. The files themselves stay.</p>
        </section>
      {:else if section === "shortcuts"}
        <p class="note lead">
          Click a shortcut and press the new keys. Backspace removes it, Esc keeps it.
        </p>
        <Shortcuts {session} />
      {:else if section === "styles"}
        <section>
          <p class="note">
            {session.config.hasUserCSS
              ? "user.css is on top of every theme."
              : "Open the folder below to get a user.css that lists what you can change."}
            {#if session.config.userThemes.length > 0}
              Your themes: {session.config.userThemes.join(", ")}.
            {:else}
              Themes you add appear under Appearance.
            {/if}
          </p>
        </section>
        <section>
          <button type="button" class="action" onclick={() => session.run("app.configFolder")}
            >Open customization folder</button
          >
          <p class="note">Your settings, shortcuts, themes, styles and icons, as plain files.</p>
        </section>
      {:else}
        <section class="about">
          <img src={icon} width="88" height="88" alt="" />
          <div>
            <h2>Markyn</h2>
            <p class="note">Version {session.version}</p>
            <p class="note">Free and open source, under the Apache License 2.0.</p>
          </div>
        </section>
        <section>
          <h2>Updates</h2>
          <div class="actions">
            {#if newest.kind === "available" && newest.itself}
              <button type="button" class="action main" onclick={() => session.installUpdate()}
                >Install version {newest.version}</button
              >
            {:else if newest.kind === "ready"}
              <button type="button" class="action main" onclick={() => session.restartToUpdate()}
                >Restart now</button
              >
            {/if}
            {#if newest.kind === "available"}
              <button
                type="button"
                class="action"
                onclick={() => session.openLink(releasePage(newest.version))}>What’s new</button
              >
            {:else if newest.kind !== "ready"}
              <button
                type="button"
                class="action"
                disabled={newest.kind === "checking" || newest.kind === "downloading"}
                onclick={() => session.run("app.checkUpdates")}>Check for updates</button
              >
            {/if}
          </div>
          <p class="note" role="status">{describeUpdate(newest, settings.checkForUpdates)}</p>
          {#if newest.kind === "available" && newest.command}
            <p class="note"><code>{newest.command}</code></p>
          {/if}
          <div class="list">
            <Switch
              title="Check once a day"
              note="Only asks for the newest version number, and sends nothing about you."
              checked={settings.checkForUpdates}
              onchange={(checkForUpdates) => update({ checkForUpdates })}
            />
          </div>
        </section>
        <section>
          <h2>Settings</h2>
          <button type="button" class="action" onclick={() => session.restoreDefaults()}
            >Restore default settings</button
          >
          <p class="note">Your shortcuts and own styles stay.</p>
        </section>
        <Uninstall {session} />
      {/if}
    </div>
  </div>
</div>

<style>
  .settings {
    position: absolute;
    z-index: 6;
    inset: 0;
    display: flex;
    background: var(--md-paper);
    color: var(--ui-text);
    font-size: 13.5px;
  }

  nav {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: 2px;
    box-sizing: border-box;
    width: 208px;
    padding: 20px 12px 20px 20px;
    background: var(--ui-side);
  }

  nav button {
    flex: none;
    padding: 7px 12px;
    border: 0;
    border-radius: calc(8px * var(--md-corners));
    background: none;
    color: var(--ui-muted);
    font: inherit;
    text-align: left;
    white-space: nowrap;
  }

  nav button:hover {
    color: var(--ui-text);
  }

  nav [aria-current] {
    background: var(--ui-fill);
    color: var(--ui-text);
    font-weight: 550;
  }

  .content {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    scrollbar-gutter: stable;
  }

  .column {
    box-sizing: border-box;
    max-width: 640px;
    margin-inline: auto;
    padding: 20px 40px 80px;
  }

  h1 {
    margin: 0 0 22px;
    color: var(--md-heading);
    font-size: 24px;
    font-weight: 680;
    letter-spacing: -0.01em;
    line-height: 1.3;
  }

  section {
    margin-top: 32px;
  }

  h1 + section {
    margin-top: 0;
  }

  h2 {
    margin: 0 0 12px;
    font-size: 13.5px;
    font-weight: 620;
  }

  .row {
    display: flex;
    gap: 24px;
    justify-content: space-between;
    align-items: center;
  }

  .row h2 {
    margin: 0;
  }

  .theme {
    margin-bottom: 12px;
  }

  .trial {
    color: var(--ui-muted);
    font-size: 12.5px;
  }

  .note {
    max-width: 58ch;
    margin: 8px 0 0;
    color: var(--ui-muted);
    font-size: 12.5px;
    line-height: 1.5;
  }

  code {
    font-family: var(--md-code-font);
    font-size: 12px;
    user-select: text;
    -webkit-user-select: text;
  }

  .lead {
    max-width: none;
    margin: -12px 0 14px;
  }

  .list > :global(label) {
    padding-block: 10px;
  }

  .list > :global(label + label) {
    border-top: var(--md-line-width) solid var(--md-line);
  }

  .action {
    padding: 8px 14px;
    border: 0;
    border-radius: calc(8px * var(--md-corners));
    background: var(--ui-fill);
    color: var(--ui-text);
    font: inherit;
    font-weight: 550;
  }

  .action:hover {
    background: var(--ui-fill-hover);
  }

  .action:disabled {
    color: var(--ui-muted);
  }

  .main,
  .main:hover {
    background: var(--md-accent-text);
    color: var(--md-paper);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .about {
    display: flex;
    gap: 20px;
    align-items: center;
  }

  .about h2 {
    margin: 0;
    font-size: 18px;
    font-weight: 680;
  }

  .about .note {
    margin-top: 3px;
  }

  @media (max-width: 680px) {
    .settings {
      flex-direction: column;
    }

    nav {
      flex-direction: row;
      width: 100%;
      padding: 4px 16px 10px;
      overflow-x: auto;
      scrollbar-width: none;
    }

    .column {
      padding-inline: 24px;
    }

    .row {
      flex-wrap: wrap;
      gap: 10px 24px;
    }
  }
</style>
