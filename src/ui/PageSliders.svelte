<script lang="ts">
import type { Settings } from "../config";
import type { Session } from "../session.svelte";
import { pageFits } from "./choices";
import Segments from "./Segments.svelte";
import Slider from "./Slider.svelte";

const { session }: { session: Session } = $props();
const uid = $props.id();
const settings = $derived(session.config.settings);
const update = (patch: Partial<Settings>) => session.updateSettings(patch);
const width = { min: 520, max: 1600, step: 20 };
let windowWidth = $state(0);

/** The text as it is on the page now, whether the user, the theme or the window decides. */
const textSize = $derived.by(() => {
  void [windowWidth, session.looks];
  const page = document.querySelector(".cm-content");
  return page ? Math.round(Number.parseFloat(getComputedStyle(page).fontSize)) : 17;
});

/** A fixed page starts at the width it has, so nothing moves until the slider does. */
function choose(pageFit: Settings["pageFit"]): void {
  const now = document.querySelector(".cm-content > .cm-line")?.getBoundingClientRect().width;
  if (pageFit !== "fixed" || !now) {
    update({ pageFit });
    return;
  }
  const near = Math.round(now / width.step) * width.step;
  update({ pageFit, pageWidth: Math.min(width.max, Math.max(width.min, near)) });
}
</script>

<svelte:window bind:innerWidth={windowWidth} />

<Slider
  title="Text size"
  min={12}
  max={26}
  step={1}
  unit=" px"
  value={settings.fontSize ?? textSize}
  auto={settings.fontSize === null}
  onchange={(fontSize) => update({ fontSize })}
  onauto={() => update({ fontSize: null })}
/>
<Slider
  title="Line spacing"
  min={1.3}
  max={2.2}
  step={0.05}
  value={settings.lineHeight}
  onchange={(lineHeight) => update({ lineHeight })}
/>
<div class="fit">
  <span id="{uid}-fit">Page width</span>
  <Segments
    labelledby="{uid}-fit"
    options={pageFits}
    value={settings.pageFit}
    onchoose={choose}
  />
</div>
{#if settings.pageFit === "fixed"}
  <Slider
    title="Width"
    {...width}
    unit=" px"
    value={settings.pageWidth}
    onchange={(pageWidth) => update({ pageWidth })}
  />
{/if}

<style>
  .fit {
    display: grid;
    gap: 8px;
    margin-bottom: 14px;
  }
</style>
