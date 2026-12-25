import type { EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";

/** The address of a link, written in the link itself or, for `[text][name]`, elsewhere. */
export function linkAddress(state: EditorState, link: SyntaxNode): string | null {
  const bare = (text: string) => text.replace(/^<|>$/g, "");
  const url = link.getChild("URL");
  if (url) return bare(state.sliceDoc(url.from, url.to));
  const label = link.getChild("LinkLabel");
  const named = label ? state.sliceDoc(label.from, label.to) : "[]";
  const text = state.sliceDoc(link.from, label?.from ?? link.to);
  const wanted = normal(named === "[]" ? text.replace(/\[\]$/, "") : named);
  for (const [, name, address] of state.doc
    .toString()
    .matchAll(/^ {0,3}(\[[^\]\n]+\]):[ \t]*(<[^>\n]*>|\S+)/gm)) {
    if (name && address && normal(name) === wanted) return bare(address);
  }
  return null;
}

function normal(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}
