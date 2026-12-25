import type { MarkdownConfig } from "@lezer/markdown";

/**
 * MDX is Markdown with components, imports and expressions in it. Markyn shows those as the code
 * they are: nothing runs, and nothing is left out as an unknown HTML tag would be.
 */
export const isMdx = (name: string): boolean => /\.mdx$/i.test(name);

const tagStart = /^<\/?(?:([A-Za-z][\w.:-]*)(?=\s|\/?>|$)|>)/;
const module =
  /^(?:import(?:\s+["'{*]|\s*\{|\s+[\w$]+\s*(?:,|\s+from\b))|export\s+(?:default|const|let|var|function|async|class|type|interface)\b|export\s*[{*])/;
/** Tags that stand in a line of text, where they work as in any Markdown. */
const inText = new Set(
  "a abbr b br cite code del em i img ins kbd mark q s small span strong sub sup time u".split(" "),
);

type Kind = "module" | "tag" | "expression";

function kindOf(line: string): Kind | null {
  const text = line.trimStart();
  if (text === line && module.test(text)) return "module";
  if (text.startsWith("{")) return "expression";
  const tag = tagStart.exec(text);
  return tag && !inText.has(tag[1] ?? "") ? "tag" : null;
}

/** Follows brackets, strings and tags through code, as far as finding its end needs. */
class Reader {
  #depth = 0;
  #inTag = false;
  #quote = "";
  #inComment = false;

  get isDone(): boolean {
    return this.#depth === 0 && !this.#inTag && this.#quote === "" && !this.#inComment;
  }

  /** Reads one line; with `stop`, only to the first place where the code can end. */
  read(text: string, stop = false): number {
    for (let index = 0; index < text.length; index++) {
      const character = text[index] ?? "";
      if (this.#inComment) {
        if (text.startsWith("*/", index)) {
          this.#inComment = false;
          index++;
        }
      } else if (this.#quote) {
        if (character === "\\") index++;
        else if (character === this.#quote) this.#quote = "";
      } else if (this.#depth > 0 && text.startsWith("/*", index)) {
        this.#inComment = true;
        index++;
      } else if ((this.#depth > 0 || this.#inTag) && /["'`]/.test(character)) {
        this.#quote = character;
      } else if (/[{([]/.test(character)) this.#depth++;
      else if (/[})\]]/.test(character)) this.#depth = Math.max(0, this.#depth - 1);
      else if (this.#depth === 0) {
        if (character === "<" && tagStart.test(text.slice(index))) this.#inTag = true;
        else if (character === ">") this.#inTag = false;
      }
      if (stop && this.isDone) return index + 1;
    }
    // An apostrophe in text is not a string that never ends.
    if (this.#quote !== "`") this.#quote = "";
    return stop ? -1 : text.length;
  }
}

/** Tells line by line whether code goes on. */
function follow(first: string): ((next: string | undefined) => boolean) | null {
  const kind = kindOf(first);
  if (!kind) return null;
  const reader = new Reader();
  reader.read(first);
  return (next) => {
    if (next === undefined) return false;
    // A tag still being typed must not take the rest of the page with it.
    if (next.trim() === "" && (kind !== "module" || reader.isDone)) return false;
    // What follows a finished tag is text again, unless it is another tag.
    if (kind !== "module" && reader.isDone && kindOf(next) !== "tag") return false;
    reader.read(next);
    return true;
  };
}

/** The number of lines the code at the start of these takes; 0 when there is none. */
export function codeLines(line: (index: number) => string | undefined): number {
  const goesOn = follow(line(0) ?? "");
  if (!goesOn) return 0;
  let count = 1;
  while (goesOn(line(count))) count++;
  return count;
}

/** The length of the component or expression a text starts with; 0 when it starts with none. */
export function inlineCode(text: string): number {
  const tag = tagStart.exec(text);
  if (!tag && !text.startsWith("{")) return 0;
  const length = Math.max(0, new Reader().read(text, true));
  const isPlain =
    tag !== null && /^[a-z]/.test(tag[1] ?? "") && !text.slice(0, length).includes("{");
  return isPlain ? 0 : length;
}

export const mdx: MarkdownConfig = {
  defineNodes: [{ name: "MdxCode", block: true }, { name: "MdxInline" }],
  // Indented text is text here, as what stands inside a component usually is.
  remove: ["IndentedCode", "HTMLBlock"],
  parseBlock: [
    {
      name: "MdxCode",
      before: "FencedCode",
      parse(cx, line) {
        const goesOn = follow(line.text.slice(line.pos ? line.basePos : 0));
        if (!goesOn) return false;
        const from = cx.lineStart + line.pos;
        while (cx.nextLine()) {
          if (!goesOn(line.text)) {
            cx.addElement(cx.elt("MdxCode", from, cx.prevLineEnd()));
            return true;
          }
        }
        cx.addElement(cx.elt("MdxCode", from, cx.prevLineEnd()));
        return true;
      },
      endLeaf: (_, line) => kindOf(line.text.slice(line.pos)) === "tag",
    },
  ],
  parseInline: [
    {
      name: "MdxInline",
      before: "Escape",
      parse(cx, next, position) {
        if (next !== 60 && next !== 123) return -1;
        const length = inlineCode(cx.slice(position, cx.end));
        return length ? cx.addElement(cx.elt("MdxInline", position, position + length)) : -1;
      },
    },
  ],
};
