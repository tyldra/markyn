/** Properties are the `key: value` lines between two `---` lines, as notes and sites use them. */
export type Value =
  | { readonly kind: "text"; readonly text: string; readonly quote: "" | "'" | '"' }
  | { readonly kind: "flag"; readonly on: boolean }
  | { readonly kind: "date"; readonly text: string }
  | {
      readonly kind: "list";
      readonly items: readonly { readonly text: string; readonly raw: string }[];
      /** What stands before each item when every one has a line of its own. */
      readonly indent: string | null;
    }
  /** Valid, but too involved to edit as a field. */
  | { readonly kind: "other"; readonly text: string };

export interface Property {
  readonly key: string;
  /** Its lines, without the last line break. */
  readonly from: number;
  readonly to: number;
  readonly keyTo: number;
  /** From right after the colon, with the space there. */
  readonly valueFrom: number;
  readonly valueTo: number;
  readonly gap: string;
  readonly value: Value;
}

export interface Change {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

const keyLine = /^("[^"]*"|'[^']*'|[^\s:#'"\-[\]{}&*!|>%@`][^:]*):(?=\s|$)([ \t]*)(.*)$/;
const closing = /^(?:---|\.\.\.)\s*$/;
const lineLimit = 100;

/**
 * The last line of properties that start at a line in the middle of a page. Elsewhere `---` is a
 * rule, so what follows must look like nothing but properties. Lines count from 1.
 */
export function propertiesEnd(
  line: (number: number) => string | undefined,
  start: number,
): number | null {
  if (!/^---\s*$/.test(line(start) ?? "") || (line(start - 1) ?? "").trim() !== "") return null;
  if (!/^[a-z][\w-]*:(?:\s|$)/.test(line(start + 1) ?? "")) return null;
  for (let number = start + 2; number < start + lineLimit; number++) {
    const text = line(number);
    if (text === undefined) return null;
    if (/^---\s*$/.test(text)) return number;
    if (!/^(?:\s|#|- |$)/.test(text) && !keyLine.test(text)) return null;
  }
  return null;
}

function scalar(raw: string): Value | null {
  const double = /^"((?:[^"\\]|\\["\\])*)"$/.exec(raw);
  if (double) {
    return { kind: "text", text: (double[1] ?? "").replace(/\\(["\\])/g, "$1"), quote: '"' };
  }
  const single = /^'((?:[^']|'')*)'$/.exec(raw);
  if (single) return { kind: "text", text: (single[1] ?? "").replaceAll("''", "'"), quote: "'" };
  if (/^(?:true|false)$/i.test(raw)) return { kind: "flag", on: raw.toLowerCase() === "true" };
  if (/^\d{4}-\d\d-\d\d$/.test(raw)) return { kind: "date", text: raw };
  return raw !== "" && needsQuotes(raw) ? null : { kind: "text", text: raw, quote: "" };
}

function itemOf(raw: string): { text: string; raw: string } | null {
  const value = scalar(raw);
  if (!value) return null;
  return { raw, text: value.kind === "text" ? value.text : raw };
}

function flowList(raw: string): Value | null {
  if (!raw.startsWith("[") || !raw.endsWith("]")) return null;
  const inside = raw.slice(1, -1);
  const items: { text: string; raw: string }[] = [];
  const part = /\s*("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,[\]{}"']+?)\s*(?:,|$)/y;
  while (part.lastIndex < inside.length) {
    if (inside.slice(part.lastIndex).trim() === "") break;
    const item = itemOf(part.exec(inside)?.[1] ?? "{");
    if (!item) return null;
    items.push(item);
  }
  return { kind: "list", items, indent: null };
}

function blockList(lines: readonly string[]): Value | null {
  const items: { text: string; raw: string }[] = [];
  let indent: string | null = null;
  for (const line of lines) {
    const found = /^(\s*)- +(.*?)\s*$/.exec(line);
    const item = found && itemOf(found[2] ?? "");
    if (!found || !item || (indent !== null && indent !== found[1])) return null;
    indent = found[1] ?? "";
    items.push(item);
  }
  return indent === null ? null : { kind: "list", items, indent };
}

/** Null when the lines are not properties. Positions count from the start of the source. */
export function parseProperties(source: string): Property[] | null {
  const lines = source.split("\n");
  if (lines.length < 2 || !/^---\s*$/.test(lines[0] ?? "") || !closing.test(lines.at(-1) ?? "")) {
    return null;
  }
  const properties: Property[] = [];
  let at = (lines[0] ?? "").length + 1;
  for (let index = 1; index < lines.length - 1; ) {
    const line = lines[index] ?? "";
    if (/^\s*(?:#.*)?$/.test(line)) {
      at += line.length + 1;
      index++;
      continue;
    }
    const found = keyLine.exec(line);
    if (!found) return null;
    const more: string[] = [];
    for (let next = index + 1; next < lines.length - 1; next++) {
      const text = lines[next] ?? "";
      if (!/^(?:\s+\S|- )/.test(text)) break;
      more.push(text);
    }
    const [, name = "", gap = "", rest = ""] = found;
    // A comment after the value stays where it is.
    const plain = /^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|(?:(?!\s#).)*)/.exec(rest)?.[0] ?? "";
    const isComment = /^\s*(?:#.*)?$/.test(rest.slice(plain.length));
    const raw = rest.startsWith("#") ? "" : (isComment ? plain : rest).trimEnd();
    const to = at + [line, ...more].join("\n").length;
    const valueFrom = at + name.length + 1;
    const value =
      more.length > 0
        ? raw === "" && rest === ""
          ? blockList(more)
          : null
        : raw.startsWith("[")
          ? flowList(raw)
          : scalar(raw);
    properties.push({
      key: name.replace(/^(["'])(.*)\1$/, "$2").trim(),
      from: at,
      to,
      keyTo: at + name.length,
      valueFrom,
      valueTo: more.length > 0 ? to : valueFrom + gap.length + raw.length,
      gap,
      value: value ?? { kind: "other", text: [rest, ...more].join("\n").trim() },
    });
    at = to + 1;
    index += more.length + 1;
  }
  return properties;
}

function needsQuotes(text: string): boolean {
  return /^[[\]{},&*!|>'"%@`#]|^[-?](?:\s|$)|:\s|:$|\s#|^\s|\s$/.test(text);
}

function write(text: string, quote: "" | "'" | '"' = "", inList = false): string {
  if (quote === "'") return `'${text.replaceAll("'", "''")}'`;
  if (quote === '"' || needsQuotes(text) || (inList && (text === "" || /[,[\]{}]/.test(text)))) {
    return `"${text.replace(/["\\]/g, "\\$&")}"`;
  }
  return text;
}

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ").trim();

export function setValue(property: Property, text: string): Change {
  const { value, valueFrom, valueTo, gap } = property;
  const wanted = oneLine(text);
  const quote = value.kind === "text" && wanted !== "" ? value.quote : "";
  const insert = wanted === "" ? "" : (gap || " ") + write(wanted, quote);
  return { from: valueFrom, to: valueTo, insert };
}

export function setItems(
  property: Property,
  items: readonly { readonly text: string; readonly raw?: string }[],
): Change {
  const { value, valueFrom, valueTo, gap } = property;
  const indent = value.kind === "list" ? value.indent : null;
  const isInline = indent === null || items.length === 0;
  const parts = items.map(({ text, raw }) => raw ?? write(oneLine(text), "", isInline));
  const insert = isInline
    ? `${gap || " "}[${parts.join(", ")}]`
    : parts.map((part) => `\n${indent}- ${part}`).join("");
  return { from: valueFrom, to: valueTo, insert };
}

/** Null when the name is empty, taken, or not one a property can have. */
export function rename(
  properties: readonly Property[],
  property: Property,
  name: string,
): Change | null {
  const key = oneLine(name);
  if (!isFree(properties, key)) return null;
  return { from: property.from, to: property.keyTo, insert: key };
}

export function remove(property: Property): Change {
  return { from: property.from, to: property.to + 1, insert: "" };
}

export function add(source: string, properties: readonly Property[], name: string): Change | null {
  const key = oneLine(name);
  if (!isFree(properties, key)) return null;
  const at = properties.at(-1)?.to ?? source.indexOf("\n");
  return { from: at, to: at, insert: `\n${key}:` };
}

function isFree(properties: readonly Property[], key: string): boolean {
  return keyLine.test(`${key}:`) && !properties.some((property) => property.key === key);
}
