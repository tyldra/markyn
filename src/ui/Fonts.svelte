<script lang="ts">
import { onMount } from "svelte";
import type { Session } from "../session.svelte";
import FontPicker from "./FontPicker.svelte";

const { session }: { session: Session } = $props();
const settings = $derived(session.config.settings);
const fonts = [
  { key: "fontFamily", title: "Text", none: "Theme font", code: false },
  { key: "headingFontFamily", title: "Headings", none: "Same as text", code: false },
  { key: "codeFontFamily", title: "Code", none: "Theme font", code: true },
] as const;
let openFont: string | null = $state(null);
onMount(() => session.loadFonts());
</script>

{#each fonts as { key, title, none, code } (key)}
  <FontPicker
    {session}
    {title}
    {none}
    {code}
    value={settings[key]}
    open={openFont === key}
    ontoggle={(open) => (openFont = open ? key : null)}
    onchoose={(name) => session.updateSettings({ [key]: name })}
  />
{/each}
