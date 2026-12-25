<script lang="ts">
interface Props {
  readonly title: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit?: string;
  readonly value: number;
  /** Whether the value is chosen for the user; left out where it cannot be. */
  readonly auto?: boolean;
  onchange(value: number): void;
  onauto?(): void;
}

const { title, min, max, step, unit = "", value, auto, onchange, onauto }: Props = $props();
const uid = $props.id();
const fill = $derived(Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)));
</script>

<div class="slider">
  <label for={uid}>{title}</label>
  <span class="value">
    {#if auto === false}
      <button type="button" aria-label="{title}: Auto" onclick={() => onauto?.()}>Auto</button>
    {/if}
    <output for={uid}>{auto ? "Auto, " : ""}{Number(value.toFixed(2))}{unit}</output>
  </span>
  <input
    id={uid}
    type="range"
    {min}
    {max}
    {step}
    {value}
    style:--fill="{fill}%"
    oninput={(event) => onchange(event.currentTarget.valueAsNumber)}
  />
</div>

<style>
  .slider {
    display: grid;
    grid-template-columns: 1fr auto;
    row-gap: 4px;
    margin-bottom: 14px;
  }

  .value {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  button {
    margin-block: -3px;
    padding: 2px 8px;
    border: 0;
    border-radius: calc(6px * var(--md-corners));
    background: var(--ui-fill);
    color: var(--ui-text);
    font: inherit;
    font-size: 0.92em;
  }

  button:hover {
    background: var(--ui-fill-hover);
  }

  output {
    color: var(--ui-muted);
    font-variant-numeric: tabular-nums;
  }

  input {
    grid-column: 1 / -1;
    width: 100%;
    height: 20px;
    margin: 0;
    border-radius: 6px;
    background: none;
    appearance: none;
    -webkit-appearance: none;
  }

  input::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 2px;
    background: linear-gradient(
      to right,
      var(--md-accent) var(--fill),
      var(--ui-track) var(--fill)
    );
  }

  input::-webkit-slider-thumb {
    width: 16px;
    height: 16px;
    margin-top: -6px;
    border-radius: 50%;
    background: var(--ui-knob);
    box-shadow: 0 0 0 0.5px rgb(0 0 0 / 18%), 0 1px 3px rgb(0 0 0 / 22%);
    appearance: none;
    -webkit-appearance: none;
  }
</style>
