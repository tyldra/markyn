import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { propertiesEnd } from "./properties";

export interface Heading {
  readonly level: number;
  readonly text: string;
  readonly from: number;
}

export function headingsIn(state: EditorState, tree = syntaxTree(state)): Heading[] {
  const found: Heading[] = [];
  for (let node: SyntaxNode | null = tree.topNode.firstChild; node; node = node.nextSibling) {
    const level = /^(?:ATX|Setext)Heading(\d)$/.exec(node.name)?.[1];
    if (node.name === "HorizontalRule") {
      // The line under the last property would make it a heading.
      const { doc } = state;
      const line = (number: number) =>
        number > 0 && number <= doc.lines ? doc.line(number).text : undefined;
      const end = propertiesEnd(line, doc.lineAt(node.from).number);
      const to = end === null ? 0 : doc.line(end).to;
      while (node.nextSibling && node.nextSibling.from < to) node = node.nextSibling;
    } else if (level) {
      const text = plainText(state.doc.lineAt(node.from).text.replace(/^\s*#+\s*|\s+#+\s*$/g, ""));
      if (text) found.push({ level: Number(level), text, from: node.from });
    } else if (node.name === "HTMLBlock") {
      const match = /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/i.exec(state.sliceDoc(node.from, node.to));
      const text = plainText(match?.[2] ?? "");
      if (match && text) found.push({ level: Number(match[1]), text, from: node.from });
    }
  }
  return found;
}

/** Reads to the end of the file, unless that takes too long. */
export function allHeadings(state: EditorState): Heading[] {
  return headingsIn(state, ensureSyntaxTree(state, state.doc.length, 50) ?? syntaxTree(state));
}

function plainText(markdown: string): string {
  return markdown
    .replace(/<[^>]*>/g, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*`~]|==|\\(?=[^\w\s])/g, "")
    .trim();
}
