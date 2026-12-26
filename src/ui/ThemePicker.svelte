<script lang="ts">
import type { Session } from "../session.svelte";
import { themesFor } from "./choices";

interface Props {
  readonly session: Session;
  readonly dark: boolean;
  /** The id of the text that names the choice. */
  readonly labelledby: string;
}

const { session, dark, labelledby }: Props = $props();
const uid = $props.id();
const settings = $derived(session.config.settings);
const value = $derived(dark ? settings.darkTheme : settings.lightTheme);
const themes = $derived(themesFor(session, dark));
</script>

<div class="themes" role="radiogroup" aria-labelledby={labelledby}>
  {#each themes as { name, title, colors } (name)}
    <label>
      <input
        type="radio"
        name={uid}
        checked={value === name}
        onchange={() => session.updateSettings(dark ? { darkTheme: name } : { lightTheme: name })}
      />
      <span
        class="page"
        aria-hidden="true"
        style:--paper={colors?.paper}
        style:--heading={colors?.heading}
        style:--muted={colors?.muted}
        style:--accent={colors?.accent}
        style:--keyword={colors?.["code-keyword"]}
        style:--string={colors?.["code-string"]}
      >
        <b>Aa</b><i></i><span class="hues"><i></i><i></i><i></i></span>
      </span>
      <span class="title">{title}</span>
    </label>
  {/each}
</div>

<style>
  .themes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(108px, 1fr));
    gap: 12px;
  }

  input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .page {
    display: flex;
    flex-direction: column;
    gap: 6px;
    box-sizing: border-box;
    height: 78px;
    padding: 10px 14px;
    border-radius: calc(9px * var(--md-corners));
    background: var(--paper, var(--ui-fill));
    box-shadow: 0 0 0 1px var(--md-line);
    transition: box-shadow 0.12s ease-out;
  }

  b {
    color: var(--heading, var(--ui-text));
    font-size: 17px;
    font-weight: 650;
    line-height: 1.3;
  }

  i {
    width: 100%;
    height: 3px;
    border-radius: calc(2px * var(--md-corners));
    background: var(--muted, var(--ui-muted));
    opacity: 0.45;
  }

  .hues {
    display: flex;
    gap: 4px;
  }

  .hues i {
    flex: 1;
    background: var(--accent, var(--ui-muted));
    opacity: 1;
  }

  .hues i:nth-child(2) {
    background: var(--keyword, var(--ui-muted));
  }

  .hues i:nth-child(3) {
    background: var(--string, var(--ui-muted));
  }

  .title {
    display: block;
    margin-top: 7px;
    overflow: hidden;
    color: var(--ui-muted);
    font-size: 12.5px;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  label:hover .page {
    box-shadow: 0 0 0 1px var(--ui-track);
  }

  :checked + .page {
    box-shadow: 0 0 0 2px var(--md-accent) !important;
  }

  :checked ~ .title {
    color: var(--ui-text);
    font-weight: 550;
  }

  :focus-visible + .page {
    outline: 2px solid var(--md-accent);
    outline-offset: 4px;
  }
</style>
