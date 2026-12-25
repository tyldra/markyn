<script lang="ts" generics="Value extends string">
interface Props {
  /** The id of the text that names the choice. */
  readonly labelledby: string;
  readonly options: readonly { readonly value: Value; readonly title: string }[];
  readonly value: Value;
  onchoose(value: Value): void;
}

const { labelledby, options, value, onchoose }: Props = $props();
const uid = $props.id();
</script>

<div class="segments" role="radiogroup" aria-labelledby={labelledby}>
  {#each options as option (option.value)}
    <label>
      <input
        type="radio"
        name={uid}
        checked={option.value === value}
        onchange={() => onchoose(option.value)}
      />
      <span>{option.title}</span>
    </label>
  {/each}
</div>

<style>
  .segments {
    display: flex;
    padding: 2px;
    border-radius: calc(9px * var(--md-corners));
    background: var(--ui-fill);
  }

  label {
    flex: 1;
  }

  span {
    display: block;
    padding: 5px 12px;
    border-radius: calc(7px * var(--md-corners));
    color: var(--ui-muted);
    text-align: center;
    white-space: nowrap;
  }

  :checked + span {
    background: var(--md-accent-text);
    color: var(--md-paper);
    font-weight: 600;
  }

  input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  :focus-visible + span {
    outline: 2px solid var(--md-accent);
    outline-offset: 1px;
  }
</style>
