/** What a version brings, in the few plain lines a dialog has room for. */
export interface ReleaseNotes {
  /** The sentence in bold at the top of the version's section. */
  readonly summary: string | null;
  /** What the user has to do. Null when the section says there is nothing. */
  readonly action: string | null;
  /** The first sentence of each entry, in the section's order; a large release's highlights alone. */
  readonly changes: readonly string[];
}

const longest = 200;
/** What the user has to do is not cut short so soon. */
const longestAction = 400;

/** Without Markdown, the pull request links at the end and the credits after them. */
function plain(text: string, most = longest): string {
  const words = text
    .replace(/<!--.*?-->/g, "")
    .replace(/\s*\(\[?#\d+.*$/, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|`/g, "")
    .trim();
  return words.length <= most ? words : `${words.slice(0, most - 1)}…`;
}

/** The sentence in bold that an entry starts with, else its first one. */
export function firstSentence(entry: string): string {
  const bold = /^\*\*([^*]+[.!?])\*\*/.exec(entry)?.[1];
  if (bold) return plain(bold);
  const text = plain(entry);
  const end = /[.!?](?=\s+\p{Lu})/u.exec(text);
  return end ? text.slice(0, end.index + 1) : text;
}

/** One version's section of CHANGELOG.md. Null when there is none. */
export function releaseNotes(changelog: string, version: string): ReleaseNotes | null {
  const lines = changelog.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start < 0) return null;
  const blocks: { heading: string; kind: "paragraph" | "entry" | "detail"; text: string }[] = [];
  let heading = "";
  // Whether the next line goes on with the last block.
  let open = false;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith("## ")) break;
    const text = line.trim();
    const last = blocks.at(-1);
    if (line.startsWith("### ")) {
      heading = text.slice(4);
      open = false;
    } else if (text === "" || /^\[[^\]]+\]: /.test(text)) {
      open = false;
    } else if (text.startsWith("- ")) {
      const kind = line.startsWith("- ") ? "entry" : "detail";
      blocks.push({ heading, kind, text: text.slice(2) });
      open = true;
    } else if (open && last) {
      last.text += ` ${text}`;
    } else {
      blocks.push({ heading, kind: "paragraph", text });
      open = true;
    }
  }
  const first = blocks[0];
  const summary = first?.heading === "" && first.kind === "paragraph" ? plain(first.text) : null;
  const action = plain(
    blocks.find((block) => block.heading === "Action needed")?.text ?? "None",
    longestAction,
  );
  const entries = blocks.filter(
    (block) => block.kind === "entry" && block.heading !== "Action needed",
  );
  const highlights = entries.filter((block) => block.heading === "Highlights");
  const changes = (highlights.length > 0 ? highlights : entries).map(({ text }) =>
    firstSentence(text),
  );
  return {
    summary,
    action: action.startsWith("None") ? null : action,
    // The summary of a release with one change says that change already.
    changes: summary !== null && changes.length === 1 ? [] : changes,
  };
}
