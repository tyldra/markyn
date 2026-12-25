import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource,
} from "@codemirror/autocomplete";
import { syntaxTree } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import type { Extension } from "@codemirror/state";
import { placeholder } from "@codemirror/view";
import { emoji, emojiNames } from "./emoji";
import type { Heading } from "./headings";
import { iconMarkup, iconName } from "./icons";
import { alerts } from "./preview/alerts";
import { slug } from "./urls";

export interface CompletionHost {
  /** Performs a command by its id. */
  run(id: string): void;
  headings(): readonly Heading[];
  /** Markdown files a link can lead to, relative to the document. */
  linkTargets(): Promise<readonly string[]>;
}

interface Insert extends Completion {
  /** A drawn icon, as markup. */
  readonly icon?: string;
  readonly picture?: string;
}

const group = (name: string, rank: number) => ({ name, rank });
const text = group("Text", 0);
const lists = group("Lists", 1);
const blocks = group("Blocks", 2);
const media = group("Media and code", 3);

/** Whether a word begins with what was typed: in the name first, else in its other words. */
function rankOf(query: string, label: string, words: string): number {
  const starts = (text: string) => ` ${text.toLowerCase()}`.includes(` ${query}`);
  if (label.toLowerCase().startsWith(query)) return 0;
  if (starts(label)) return 1;
  return starts(words) ? 2 : 3;
}

/** What `/` offers on an empty line: a command, its hint, other words for it, and its icon. */
const inserts = [
  ["paragraph.heading1", "Heading 1", "#", "title h1", text, "M4 3.5v9M12 3.5v9M4 8h8"],
  ["paragraph.heading2", "Heading 2", "##", "h2", text, "M4 3.5v9M12 3.5v9M4 8h8"],
  ["paragraph.heading3", "Heading 3", "###", "h3", text, "M4 3.5v9M12 3.5v9M4 8h8"],
  ["paragraph.quote", "Quote", ">", "blockquote", text, "M3.5 3.5v9M7 5h6M7 8h6M7 11h4"],
  [
    "paragraph.bulletList",
    "Bulleted list",
    "-",
    "unordered",
    lists,
    "M6.5 4.5h7M6.5 8h7M6.5 11.5h7M3 4.5v.1M3 8v.1M3 11.5v.1",
  ],
  [
    "paragraph.orderedList",
    "Numbered list",
    "1.",
    "ordered",
    lists,
    "M7 4.5h6.5M7 8h6.5M7 11.5h6.5M2.8 3.5l1-.5v3.2M2.6 10h1.8l-1.8 2.8h1.9",
  ],
  [
    "paragraph.taskList",
    "Task list",
    "- [ ]",
    "todo checkbox",
    lists,
    "M3 3h10v10H3zM5.6 8.1l1.7 1.7 3.2-3.5",
  ],
  [
    "paragraph.table",
    "Table",
    "| |",
    "grid rows columns",
    blocks,
    "M2.5 3.5h11v9h-11zM2.5 6.7h11M8 3.5v9",
  ],
  [
    "paragraph.alert",
    "Alert",
    "> [!NOTE]",
    "callout note tip warning caution important",
    blocks,
    "M8 2.3 14.2 13H1.8zM8 6.3v3.1M8 11.1v.1",
  ],
  [
    "paragraph.properties",
    "Properties",
    "key: value",
    "front matter metadata yaml tags",
    blocks,
    "M2.8 3.2h4.4l6 6-4.2 4.2-6.2-6.2zM5.4 5.6v.1",
  ],
  [
    "paragraph.details",
    "Folding section",
    "<details>",
    "toggle collapse accordion",
    blocks,
    "m3 4.5 3 3-3 3M8.5 4.5h5M8.5 8h5M8.5 11.5h3",
  ],
  [
    "paragraph.contents",
    "Table of contents",
    "[TOC]",
    "outline",
    blocks,
    "M3 4h10M5.5 8H13M5.5 12H13",
  ],
  ["paragraph.rule", "Divider", "---", "horizontal rule line", blocks, "M2.5 8h11"],
  [
    "format.image",
    "Image",
    "![]()",
    "picture photo",
    media,
    "M2.5 3.5h11v9h-11zM2.8 11l3-3 2.4 2.4 1.8-1.7 3 2.8M10.5 6v.1",
  ],
  [
    "paragraph.codeBlock",
    "Code block",
    "```",
    "fence snippet",
    media,
    "M6 4 2.5 8 6 12M10 4l3.5 4-3.5 4",
  ],
  ["paragraph.math", "Math", "$$", "formula equation latex", media, "M12 4V3H4l4.5 5L4 13h8v-1"],
  [
    "paragraph.diagram",
    "Diagram",
    "mermaid",
    "flowchart chart graph",
    media,
    "M5.5 2.5h5v3h-5zM2 10.5h5v3H2zM9 10.5h5v3H9zM8 5.5V8M4.5 10.5V8h7v2.5",
  ],
  [
    "format.footnote",
    "Footnote",
    "[^1]",
    "reference note",
    media,
    "M3 4.5h6M3 8h10M3 11.5h7M12 3v3M10.7 3.7l2.6 1.6M13.3 3.7l-2.6 1.6",
  ],
] as const;

function insertMenu(host: CompletionHost): CompletionSource {
  const options = inserts.map(
    ([id, label, detail, words, section, icon]): Insert & { words: string } => ({
      label,
      words,
      detail,
      section,
      icon: iconMarkup(iconName(id), icon),
      apply(view, _, from, to) {
        view.dispatch({ changes: { from: from - 1, to }, userEvent: "delete" });
        host.run(id);
      },
    }),
  );
  return (context) => {
    const typed = context.matchBefore(/^[ \t]*\/[\w ]*$/);
    if (!typed || inCode(context)) return null;
    const from = typed.from + typed.text.indexOf("/") + 1;
    const query = context.state.sliceDoc(from, context.pos).toLowerCase();
    if (query === "") return { from, options, filter: false };
    const found = options
      .map((option) => ({ option, rank: rankOf(query, option.label, option.words) }))
      .filter(({ rank }) => rank < 3)
      .sort((a, b) => a.rank - b.rank)
      // One list by relevance: groups would put a weaker match first.
      .map(({ option: { section: _, ...rest } }) => rest);
    return found.length > 0 ? { from, options: found, filter: false } : null;
  };
}

function inCode({ state, pos }: CompletionContext): boolean {
  for (let node = syntaxTree(state).resolveInner(pos, -1); ; ) {
    if (/^(?:FencedCode|CodeBlock|InlineCode|FrontMatter|HTMLBlock|BlockMath)$/.test(node.name)) {
      return true;
    }
    if (!node.parent) return false;
    node = node.parent;
  }
}

const languageNames: readonly Completion[] = [
  { label: "mermaid", detail: "Diagram" },
  ...languages.flatMap(({ name, alias }) =>
    [...new Set([name.toLowerCase(), ...alias])]
      .filter((label) => /^[\w+#-]+$/.test(label))
      .map((label) => ({ label, detail: name })),
  ),
];

function codeLanguage(context: CompletionContext): CompletionResult | null {
  const typed = context.matchBefore(/^\s*(?:`{3,}|~{3,})[\w+#-]+$/);
  if (!typed) return null;
  const from = typed.from + (/[`~]+/.exec(typed.text)?.index ?? 0);
  const name = typed.text.replace(/^\s*[`~]+/, "");
  // A whole name needs no help, and Return should go on to the code.
  if (languageNames.some(({ label }) => label === name)) return null;
  const start = from + (typed.text.trimStart().length - name.length);
  return { from: start, options: languageNames };
}

const alertKinds: readonly Completion[] = Object.entries(alerts).map(([kind, label], index) => ({
  label: kind,
  displayLabel: label,
  boost: -index,
  apply(view, _, from, to) {
    const end = view.state.sliceDoc(to, to + 1) === "]" ? to + 1 : to;
    view.dispatch({
      changes: { from, to: end, insert: `${kind}]` },
      selection: { anchor: from + kind.length + 1 },
      userEvent: "input.complete",
    });
  },
}));

function alertKind(context: CompletionContext): CompletionResult | null {
  const typed = context.matchBefore(/^\s*>\s*\[!\w*$/);
  if (!typed) return null;
  return { from: typed.from + typed.text.indexOf("!") + 1, options: alertKinds, validFor: /^\w*$/ };
}

let emojiOptions: readonly Insert[] | undefined;

function emojiName(context: CompletionContext): CompletionResult | null {
  const typed = context.matchBefore(/(?:^|[\s(]):[\w+-]{2,}$/);
  if (!typed || inCode(context)) return null;
  emojiOptions ??= emojiNames.map((name) => ({
    label: name,
    picture: emoji(name) ?? "",
    apply: `${name}:`,
  }));
  const from = typed.from + typed.text.indexOf(":") + 1;
  return { from, options: emojiOptions, validFor: /^[\w+-]*$/ };
}

function linkTarget(host: CompletionHost): CompletionSource {
  return async (context) => {
    const typed = context.matchBefore(/\]\([^()\s]*$/);
    if (!typed || inCode(context)) return null;
    const files = await host.linkTargets().catch(() => []);
    if (context.aborted) return null;
    const headings = host.headings().map(
      ({ text: title }, index): Completion => ({
        label: `#${slug(title)}`,
        displayLabel: title,
        detail: "On this page",
        boost: -Math.min(index, 90),
      }),
    );
    const paths = files.map((path): Completion => {
      const label = path.split("/").map(encodeURIComponent).join("/").replace(/[()]/g, escape);
      return { label, displayLabel: path };
    });
    return { from: typed.from + 2, options: [...headings, ...paths], validFor: /^[^()\s]*$/ };
  };
}

export function completions(host: CompletionHost): Extension {
  return [
    autocompletion({
      icons: false,
      override: [insertMenu(host), codeLanguage, alertKind, emojiName, linkTarget(host)],
      tooltipClass: () => "md-complete",
      optionClass: (option: Insert) => (option.icon ? "md-complete-insert" : ""),
      addToOptions: [
        {
          position: 20,
          render({ icon, picture }: Insert) {
            if (!icon && !picture) return null;
            const element = document.createElement("span");
            element.className = "md-complete-icon";
            element.setAttribute("aria-hidden", "true");
            if (icon) element.innerHTML = icon;
            else element.textContent = picture ?? "";
            return element;
          },
        },
      ],
    }),
    placeholder("Write, or press / to insert"),
  ];
}
