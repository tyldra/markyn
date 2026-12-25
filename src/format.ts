import { redo, undo } from "@codemirror/commands";
import { findNext, findPrevious, openSearchPanel } from "@codemirror/search";
import { type ChangeSpec, EditorSelection } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { focusProperties } from "./preview/properties";
import { focusTable } from "./preview/table";

type Edit = (view: EditorView) => void;

/** Puts markers around each selection, or takes them away when they are already there. */
export function wrap(open: string, close = open): Edit {
  return (view) => {
    const { state } = view;
    view.dispatch(
      state.changeByRange((range) => {
        let { from, to } = range;
        if (range.empty) {
          const word = state.wordAt(range.head);
          if (word) ({ from, to } = word);
        }
        const outside =
          state.sliceDoc(from - open.length, from) === open &&
          state.sliceDoc(to, to + close.length) === close &&
          // A single star next to another one belongs to bold text.
          !(
            open === "*" &&
            state.sliceDoc(from - 2, from - 1) === "*" &&
            state.sliceDoc(from - 3, from - 2) !== "*"
          );
        if (outside && from >= open.length) {
          return {
            changes: [
              { from: from - open.length, to: from },
              { from: to, to: to + close.length },
            ],
            range: EditorSelection.range(range.anchor - open.length, range.head - open.length),
          };
        }
        return {
          changes: [
            { from, insert: open },
            { from: to, insert: close },
          ],
          range: EditorSelection.range(range.anchor + open.length, range.head + open.length),
        };
      }),
      { userEvent: "input.format", scrollIntoView: true },
    );
  };
}

const anyPrefix = /^(\s*)(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)?/;

/** Gives each selected line a prefix in place of its current one; the same prefix again removes it. */
export function prefix(make: (index: number) => string): Edit {
  return (view) => {
    const { state } = view;
    const changes: ChangeSpec[] = [];
    const { from, to } = state.selection.main;
    const first = state.doc.lineAt(from).number;
    const last = state.doc.lineAt(to).number;
    const lines = Array.from({ length: last - first + 1 }, (_, index) =>
      state.doc.line(first + index),
    );
    const present = lines.every((line, index) => {
      const text = line.text.trimStart();
      const wanted = make(index);
      return wanted !== "" && text.startsWith(wanted) && !(wanted === "- " && /^- \[/.test(text));
    });
    lines.forEach((line, index) => {
      const match = anyPrefix.exec(line.text);
      const indent = match?.[1]?.length ?? 0;
      changes.push({
        from: line.from + indent,
        to: line.from + (match?.[0].length ?? 0),
        insert: present ? "" : make(index),
      });
    });
    view.dispatch({ changes, userEvent: "input.format", scrollIntoView: true });
  };
}

/** Puts a block on lines of its own after the current line. */
function insertBlock(text: string, cursor: number): Edit {
  return (view) => {
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const empty = line.text.trim() === "";
    const lead = empty ? "" : "\n\n";
    const at = empty ? line.from : line.to;
    view.dispatch({
      changes: { from: at, to: line.to, insert: `${lead}${text}\n` },
      selection: { anchor: at + lead.length + cursor },
      userEvent: "input.format",
      scrollIntoView: true,
    });
  };
}

function table(view: EditorView): void {
  const text = "|  |  |\n| --- | --- |\n|  |  |";
  // The cursor goes below, as the table shows its source while the cursor is in it.
  insertBlock(text, text.length + 1)(view);
  focusTable(view, view.state.selection.main.head - text.length - 1);
}

/** Starts a note at the end of the file and puts the cursor in it. */
function footnote(view: EditorView): void {
  const { doc, selection } = view.state;
  const text = doc.toString();
  let number = 1;
  while (text.includes(`[^${number}]`)) number++;
  const lead = /^\[\^[^\]]+\]:/.test(doc.line(doc.lines).text) ? "\n" : "\n\n";
  const note = `${text.endsWith("\n") ? lead.slice(1) : lead}[^${number}]: `;
  const changes = view.state.changes([
    { from: selection.main.to, insert: `[^${number}]` },
    { from: doc.length, insert: view.state.toText(note.replaceAll("\n", view.state.lineBreak)) },
  ]);
  view.dispatch({
    changes,
    selection: { anchor: changes.newLength },
    userEvent: "input.format",
    scrollIntoView: true,
  });
}

/** Properties go to the top of the file, unless it has some; then they start at the cursor. */
function properties(view: EditorView): void {
  const source = "---\nstatus: draft\n---";
  const hasTop = /^---\s*$/.test(view.state.doc.line(1).text);
  if (hasTop) {
    insertBlock(`${source}\n`, source.length + 2)(view);
    focusProperties(view, view.state.selection.main.head - source.length - 2);
    return;
  }
  const { lineBreak } = view.state;
  view.dispatch({
    changes: { from: 0, insert: view.state.toText(`${source}\n\n`.replaceAll("\n", lineBreak)) },
    selection: { anchor: source.length + 2 },
    userEvent: "input.format",
    scrollIntoView: true,
  });
  focusProperties(view, 0);
}

function link(view: EditorView): void {
  const { from, to } = view.state.selection.main;
  const text = view.state.sliceDoc(from, to);
  view.dispatch({
    changes: { from, to, insert: `[${text}]()` },
    selection: { anchor: text ? to + 3 : from + 1 },
    userEvent: "input.format",
  });
}

export const edits: Readonly<Record<string, Edit>> = {
  "edit.undo": undo,
  "edit.redo": redo,
  "edit.find": openSearchPanel,
  "edit.findNext": findNext,
  "edit.findPrevious": findPrevious,
  "paragraph.text": prefix(() => ""),
  "paragraph.heading1": prefix(() => "# "),
  "paragraph.heading2": prefix(() => "## "),
  "paragraph.heading3": prefix(() => "### "),
  "paragraph.heading4": prefix(() => "#### "),
  "paragraph.heading5": prefix(() => "##### "),
  "paragraph.heading6": prefix(() => "###### "),
  "paragraph.quote": prefix(() => "> "),
  "paragraph.alert": insertBlock("> [!NOTE]\n> ", 12),
  "paragraph.bulletList": prefix(() => "- "),
  "paragraph.orderedList": prefix((index) => `${index + 1}. `),
  "paragraph.taskList": prefix(() => "- [ ] "),
  "paragraph.codeBlock": insertBlock("```\n\n```", 3),
  "paragraph.table": table,
  "paragraph.math": insertBlock("$$\n\n$$", 3),
  "paragraph.diagram": insertBlock("```mermaid\nflowchart LR\n  A --> B\n```", 24),
  "paragraph.details": insertBlock(
    "<details>\n<summary>Title</summary>\n\nText\n\n</details>\n",
    19,
  ),
  "paragraph.contents": insertBlock("[TOC]\n", 7),
  "paragraph.properties": properties,
  "paragraph.rule": insertBlock("---\n", 4),
  "format.bold": wrap("**"),
  "format.italic": wrap("*"),
  "format.underline": wrap("<u>", "</u>"),
  "format.code": wrap("`"),
  "format.strikethrough": wrap("~~"),
  "format.highlight": wrap("=="),
  "format.math": wrap("$"),
  "format.link": link,
  "format.footnote": footnote,
};
