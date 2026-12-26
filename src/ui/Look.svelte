<script lang="ts">
import type { Session } from "../session.svelte";
import { appearances, symbols } from "./choices";
import Fonts from "./Fonts.svelte";
import PageSliders from "./PageSliders.svelte";
import Segments from "./Segments.svelte";
import Slider from "./Slider.svelte";
import Switch from "./Switch.svelte";
import ThemeMenu from "./ThemeMenu.svelte";

const { session }: { session: Session } = $props();
const uid = $props.id();
const settings = $derived(session.config.settings);
</script>

<aside id="look" aria-label="Look">
  <section>
    <h2 id="{uid}-appearance">Appearance</h2>
    <Segments
      labelledby="{uid}-appearance"
      options={appearances}
      value={settings.appearance}
      onchoose={(appearance) => session.updateSettings({ appearance })}
    />
    <ThemeMenu {session} />
  </section>

  <section>
    <h2>Fonts</h2>
    <Fonts {session} />
  </section>

  <section>
    <h2>Page</h2>
    <PageSliders {session} />
  </section>

  <section>
    <h2 id="{uid}-symbols">Show Markdown symbols</h2>
    <Segments
      labelledby="{uid}-symbols"
      options={symbols}
      value={settings.showSymbols}
      onchoose={(showSymbols) => session.updateSettings({ showSymbols })}
    />
    <div class="switches">
      <Switch
        title="Line numbers"
        checked={settings.lineNumbers}
        onchange={(lineNumbers) => session.updateSettings({ lineNumbers })}
      />
      <Switch
        title="Check spelling"
        checked={settings.spellcheck}
        onchange={(spellcheck) => session.updateSettings({ spellcheck })}
      />
    </div>
    <Slider
      title="Spaces in a tab"
      min={1}
      max={8}
      step={1}
      value={settings.tabSize}
      onchange={(tabSize) => session.updateSettings({ tabSize })}
    />
  </section>

  <button type="button" onclick={() => session.run("app.settings")}>All settings</button>
</aside>

<style>
  aside {
    /* Holds the hidden inputs in it, which would otherwise make the window itself scroll. */
    position: relative;
    flex: none;
    box-sizing: border-box;
    width: 288px;
    padding: 6px 20px 28px;
    overflow-y: auto;
    background: var(--ui-side);
    border-left: var(--md-line-width) solid var(--md-line);
    color: var(--ui-text);
    font-size: 13px;
  }

  section {
    margin-bottom: 26px;
  }

  .switches {
    margin-block: 8px;
  }

  h2 {
    margin: 0 0 10px;
    font-size: 13px;
    font-weight: 620;
  }

  aside > button {
    width: 100%;
    padding: 8px;
    border: 0;
    border-radius: calc(8px * var(--md-corners));
    background: var(--ui-fill);
    color: var(--ui-text);
    font: inherit;
    font-weight: 550;
  }

  aside > button:hover {
    background: var(--ui-fill-hover);
  }

  @media (max-width: 860px) {
    aside {
      position: absolute;
      z-index: 5;
      top: 0;
      right: 0;
      bottom: 0;
      border: 0;
      box-shadow: var(--ui-shadow);
    }
  }
</style>
