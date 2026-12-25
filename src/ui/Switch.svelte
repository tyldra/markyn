<script lang="ts">
interface Props {
  readonly title: string;
  readonly note?: string | undefined;
  readonly checked: boolean;
  onchange(checked: boolean): void;
}

const { title, note, checked, onchange }: Props = $props();
const uid = $props.id();
</script>

<label>
  <span class="text">
    <span id="{uid}-title">{title}</span>
    {#if note}<small id="{uid}-note">{note}</small>{/if}
  </span>
  <input
    type="checkbox"
    role="switch"
    aria-labelledby="{uid}-title"
    aria-describedby={note ? `${uid}-note` : undefined}
    {checked}
    onchange={(event) => onchange(event.currentTarget.checked)}
  />
</label>

<style>
  label {
    display: flex;
    gap: 24px;
    justify-content: space-between;
    align-items: center;
    min-height: 32px;
  }

  .text {
    display: grid;
    gap: 2px;
  }

  small {
    color: var(--ui-muted);
    font-size: 12.5px;
    line-height: 1.45;
  }

  input {
    position: relative;
    flex: none;
    width: 34px;
    height: 20px;
    margin: 0;
    border-radius: 10px;
    background: var(--ui-track);
    transition: background 0.15s ease-out;
    appearance: none;
    -webkit-appearance: none;
  }

  input::after {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--ui-knob);
    box-shadow: 0 1px 2px rgb(0 0 0 / 25%);
    transition: translate 0.15s ease-out;
    content: "";
  }

  input:checked {
    background: var(--md-accent);
  }

  input:checked::after {
    translate: 14px 0;
  }
</style>
