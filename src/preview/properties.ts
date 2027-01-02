import { type EditorView, WidgetType } from "@codemirror/view";
import { iconMarkup } from "../icons";
import { isComposing } from "../keys";
import {
  add,
  type Change,
  type Property,
  parseProperties,
  remove,
  rename,
  setItems,
  setValue,
} from "../properties";

const icons = {
  text: "M3 4.5h10M3 8h10M3 11.5h6",
  list: "M2.8 3.2h4.4l6 6-4.2 4.2-6.2-6.2zM5.4 5.6v.1",
  date: "M2.8 4h10.4v9H2.8zM2.8 6.8h10.4M5.6 2.5V4M10.4 2.5V4",
  flag: "M3 3h10v10H3zM5.6 8.1l1.7 1.7 3.2-3.5",
  other: "M6 3.2 3.2 8 6 12.8M10 3.2 12.8 8 10 12.8",
  add: "M8 3.5v9M3.5 8h9",
  remove: "m5 5 6 6m0-6-6 6",
};

function icon(name: keyof typeof icons): SVGSVGElement {
  const holder = document.createElement("div");
  holder.innerHTML = iconMarkup(`property-${name}`, icons[name]);
  return holder.firstElementChild as SVGSVGElement;
}

function element(tag: string, className: string, text = ""): HTMLElement {
  const made = document.createElement(tag);
  made.className = className;
  made.textContent = text;
  return made;
}

/** The properties as they read, for a page that is exported or printed. */
export function drawProperties(source: string): HTMLElement | null {
  const properties = parseProperties(source);
  if (!properties) return null;
  const list = element("dl", "md-properties");
  for (const { key, value } of properties) {
    const name = element("dt", "md-property-key");
    name.append(icon(value.kind), key);
    const shown = element("dd", "md-property-value");
    if (value.kind === "list") {
      shown.append(...value.items.map(({ text }) => element("span", "md-chip", text)));
    } else if (value.kind === "flag") shown.textContent = value.on ? "Yes" : "No";
    else shown.textContent = value.text;
    list.append(name, shown);
  }
  return list;
}

const views = new WeakMap<HTMLElement, PropertiesView>();

/** Puts the cursor in the first or last field of the properties that start at a position. */
export function focusProperties(view: EditorView, from: number, last = false): boolean {
  for (const dom of view.contentDOM.querySelectorAll<HTMLElement>(".md-block-properties")) {
    if (view.posAtDOM(dom) === from) return views.get(dom)?.enter(last) ?? false;
  }
  return false;
}

export class PropertiesWidget extends WidgetType {
  readonly source: string;

  constructor(source: string) {
    super();
    this.source = source;
  }

  override eq(other: PropertiesWidget): boolean {
    return other.source === this.source;
  }

  override toDOM(view: EditorView): HTMLElement {
    const properties = new PropertiesView(view, this.source);
    views.set(properties.dom, properties);
    return properties.dom;
  }

  /** Keeps the field being typed in, instead of drawing them all again. */
  override updateDOM(dom: HTMLElement): boolean {
    const properties = views.get(dom);
    properties?.update(this.source);
    return properties !== undefined;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

/** Properties as named fields. Each edit changes only the value, name or item it is about. */
class PropertiesView {
  readonly dom = element("div", "md-block md-block-properties");
  readonly #view: EditorView;
  readonly #rows = element("div", "md-properties");
  #source: string;
  #properties: readonly Property[];
  /** The change comes from the field being typed in, which already shows it. */
  #typing = false;
  #naming = false;

  constructor(view: EditorView, source: string) {
    this.#view = view;
    this.#source = source;
    this.#properties = parseProperties(source) ?? [];
    this.#rows.setAttribute("role", "group");
    this.#rows.setAttribute("aria-label", "Properties");
    const bar = element("div", "md-properties-bar");
    bar.append(
      this.#button("Add property", "add", () => {
        this.#naming = true;
        this.#build();
        this.#focus("new");
      }),
      this.#button("Edit as text", "other", () => this.#showSource(0)),
    );
    this.dom.append(this.#rows, bar);
    this.#build();
    this.dom.addEventListener("keydown", (event) => this.#key(event));
    this.dom.addEventListener("focusout", () =>
      setTimeout(() => {
        // What was typed can have become a date or a checkbox.
        if (this.dom.isConnected && !this.dom.contains(document.activeElement)) this.#build();
      }),
    );
  }

  update(source: string): void {
    this.#source = source;
    this.#properties = parseProperties(source) ?? [];
    if (!this.#typing) this.#build();
  }

  enter(last: boolean): boolean {
    const fields = this.#fields();
    const field = last ? fields.at(-1) : fields[0];
    if (field) placeCaret(field);
    return field !== undefined;
  }

  #fields(): HTMLElement[] {
    return [...this.#rows.querySelectorAll<HTMLElement>("[data-field]:not(.md-property-key *)")];
  }

  #focus(field: string): void {
    const found = this.#rows.querySelector<HTMLElement>(`[data-field="${field}"]`);
    if (found) placeCaret(found);
  }

  #button(label: string, name: keyof typeof icons, run: () => void): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.append(icon(name));
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", run);
    return button;
  }

  /** Text edited where it stands. */
  #field(id: string, label: string, text: string): HTMLElement {
    const field = element("span", "md-property-field", text);
    field.contentEditable = "plaintext-only";
    field.spellcheck = false;
    field.dataset.field = id;
    field.setAttribute("role", "textbox");
    field.setAttribute("aria-label", label);
    return field;
  }

  #build(): void {
    const active = document.activeElement;
    const held = active instanceof HTMLElement && this.#rows.contains(active) ? active : null;
    this.#rows.replaceChildren(...this.#properties.map((_, index) => this.#row(index)));
    if (this.#naming) this.#rows.append(this.#newRow());
    else if (this.#properties.length === 0) {
      this.#rows.append(element("span", "md-properties-empty", "No properties yet"));
    }
    if (held?.dataset.field) this.#focus(held.dataset.field);
    this.#view.requestMeasure();
  }

  #row(index: number): HTMLElement {
    const { key, value } = this.#properties[index] as Property;
    const row = element("div", "md-property");
    const name = element("span", "md-property-key");
    const nameField = this.#field(`${index}.key`, "Name", key);
    nameField.addEventListener("focusout", () => {
      const property = this.#properties[index];
      const text = nameField.textContent ?? "";
      if (!property || text.trim() === property.key) return;
      const change = rename(this.#properties, property, text);
      if (change) this.#dispatch(change);
      else nameField.textContent = property.key;
    });
    name.append(icon(value.kind), nameField);
    const shown = element("span", "md-property-value");
    this.#draw(shown, index, key);
    row.append(
      name,
      shown,
      this.#button(`Remove ${key}`, "remove", () => {
        const property = this.#properties[index];
        if (property) this.#dispatch(remove(property));
      }),
    );
    return row;
  }

  #draw(shown: HTMLElement, index: number, key: string): void {
    const property = this.#properties[index] as Property;
    const { value } = property;
    const id = `${index}.value`;
    const type = (text: string) => {
      const current = this.#properties[index];
      if (current) this.#dispatch(setValue(current, text), true);
    };
    switch (value.kind) {
      case "text": {
        const field = this.#field(id, key, value.text);
        field.dataset.placeholder = "Empty";
        field.addEventListener("input", () => type(field.textContent ?? ""));
        shown.append(field);
        return;
      }
      case "flag":
      case "date": {
        const input = document.createElement("input");
        input.dataset.field = id;
        input.setAttribute("aria-label", key);
        if (value.kind === "flag") {
          input.type = "checkbox";
          input.className = "md-checkbox";
          input.checked = value.on;
          input.addEventListener("change", () => type(String(input.checked)));
        } else {
          input.type = "date";
          input.value = value.text;
          input.addEventListener("change", () => type(input.value));
        }
        shown.append(input);
        return;
      }
      case "list":
        this.#drawList(shown, index, key);
        return;
      case "other": {
        const code = element("code", "md-property-code", value.text);
        code.title = "Edit as text";
        code.addEventListener("click", () => this.#showSource(property.valueTo));
        shown.append(code);
      }
    }
  }

  #drawList(shown: HTMLElement, index: number, key: string): void {
    const itemsNow = () => {
      const value = this.#properties[index]?.value;
      return value?.kind === "list" ? value.items : [];
    };
    const save = (items: readonly { text: string; raw?: string }[]) => {
      const property = this.#properties[index];
      if (property) this.#dispatch(setItems(property, items));
    };
    itemsNow().forEach(({ text }, position) => {
      const chip = element("span", "md-chip", text);
      chip.append(
        this.#button(`Remove ${text}`, "remove", () =>
          save(itemsNow().filter((_, other) => other !== position)),
        ),
      );
      shown.append(chip);
    });
    const field = this.#field(`${index}.value`, `Add to ${key}`, "");
    field.classList.add("md-chip-new");
    field.dataset.placeholder = "Add…";
    const commit = () => {
      const text = (field.textContent ?? "").trim();
      field.textContent = "";
      if (text) save([...itemsNow(), { text }]);
      return text !== "";
    };
    field.addEventListener("focusout", commit);
    field.addEventListener("keydown", (event) => {
      if (isComposing(event)) return;
      if (event.key === "," || event.key === "Enter") {
        if (!commit() && event.key === "Enter") return;
        event.preventDefault();
        event.stopPropagation();
      } else if (event.key === "Backspace" && field.textContent === "") {
        event.preventDefault();
        save(itemsNow().slice(0, -1));
      }
    });
    shown.append(field);
  }

  #newRow(): HTMLElement {
    const row = element("div", "md-property");
    const name = element("span", "md-property-key");
    const field = this.#field("new", "Name of the new property", "");
    field.dataset.placeholder = "Name";
    const finish = (enter: boolean) => {
      if (!this.#naming) return;
      this.#naming = false;
      const change = add(this.#source, this.#properties, field.textContent ?? "");
      if (change) this.#dispatch(change);
      else this.#build();
      if (change && enter) this.#focus(`${this.#properties.length - 1}.value`);
    };
    field.addEventListener("focusout", () => finish(false));
    field.addEventListener("keydown", (event) => {
      if (isComposing(event) || !["Enter", "Tab", "Escape"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") field.textContent = "";
      finish(event.key !== "Escape");
      if (event.key === "Escape") this.#leave(true);
    });
    name.append(icon("text"), field);
    row.append(name);
    return row;
  }

  #key(event: KeyboardEvent): void {
    if (isComposing(event) || !(event.target instanceof HTMLElement)) return;
    const { target } = event;
    if (event.key === "Escape") {
      event.preventDefault();
      this.#leave(true);
      return;
    }
    const isDate = target instanceof HTMLInputElement && target.type === "date";
    const down = event.key === "Enter" || (event.key === "ArrowDown" && !isDate);
    if (!down && (event.key !== "ArrowUp" || isDate)) return;
    if (target instanceof HTMLButtonElement) return;
    event.preventDefault();
    const row = target.closest(".md-property");
    const fields = this.#fields();
    const index = fields.findIndex((field) => row?.contains(field));
    const next = fields[index + (down ? 1 : -1)];
    if (next) placeCaret(next);
    else this.#leave(down);
  }

  #leave(after: boolean): void {
    const from = this.#view.posAtDOM(this.dom);
    const { length } = this.#view.state.doc;
    const anchor = after ? Math.min(length, from + this.#source.length + 1) : Math.max(0, from - 1);
    if (after || from > 0) this.#view.dispatch({ selection: { anchor }, scrollIntoView: true });
    this.#view.focus();
  }

  #showSource(offset: number): void {
    const anchor = this.#view.posAtDOM(this.dom) + (offset || this.#source.indexOf("\n") + 1);
    this.#view.dispatch({ selection: { anchor }, userEvent: "select", scrollIntoView: true });
    this.#view.focus();
  }

  #dispatch({ from, to, insert }: Change, typing = false): void {
    const { state } = this.#view;
    const base = this.#view.posAtDOM(this.dom);
    const end = base + this.#source.length;
    const changes = state.changes({
      from: base + from,
      to: base + to,
      insert: state.toText(insert.replaceAll("\n", state.lineBreak)),
    });
    // The editor's own cursor would turn the fields into text if it stood in them.
    const { main } = state.selection;
    const isInside = main.from <= end && main.to >= base;
    const after = Math.min(changes.newLength, changes.mapPos(end, 1) + 1);
    this.#typing = typing;
    this.#view.dispatch({
      changes,
      userEvent: typing ? "input.type" : "input.property",
      ...(isInside ? { selection: { anchor: after } } : {}),
    });
    this.#typing = false;
  }
}

function placeCaret(field: HTMLElement): void {
  field.focus();
  if (field instanceof HTMLInputElement) return;
  const range = document.createRange();
  range.selectNodeContents(field);
  range.collapse(false);
  const selection = getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}
