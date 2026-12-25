import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { type FolderEntry, host } from "./bridge";

export interface FileRow {
  readonly entry: FolderEntry;
  readonly depth: number;
  readonly open: boolean;
}

/** The folder in the sidebar. Reads a folder when it is opened, so large ones stay fast. */
export class FileTree {
  /** The folder's name; null when the window has none. */
  root: string | null = $state(null);
  /** The open document, relative to the folder. */
  current: string | null = $state(null);
  readonly #entries = new SvelteMap<string, readonly FolderEntry[]>();
  readonly #open = new SvelteSet<string>();

  readonly rows: readonly FileRow[] = $derived.by(() => this.#rowsIn("", 0));

  #rowsIn(folder: string, depth: number): FileRow[] {
    return (this.#entries.get(folder) ?? []).flatMap((entry) => {
      const open = entry.folder && this.#open.has(entry.path);
      const row = { entry, depth, open };
      return open ? [row, ...this.#rowsIn(entry.path, depth + 1)] : [row];
    });
  }

  async toggle(path: string): Promise<void> {
    if (this.#open.delete(path)) return;
    await this.#read(path);
    this.#open.add(path);
  }

  /** Reads what is in view again, and opens the folders that lead to the document. */
  async refresh(): Promise<void> {
    await this.#read("");
    const parts = this.current?.split("/").slice(0, -1) ?? [];
    parts.forEach((_, index) => {
      this.#open.add(parts.slice(0, index + 1).join("/"));
    });
    await Promise.all(
      [...this.#open].map((path) =>
        // Deleted or renamed meanwhile.
        this.#read(path).catch(() => {
          this.#open.delete(path);
        }),
      ),
    );
  }

  /** Shows another folder from the top. */
  async restart(): Promise<void> {
    this.#open.clear();
    this.#entries.clear();
    await this.refresh();
  }

  async #read(path: string): Promise<void> {
    const listing = await host.listFolder(path);
    this.root = listing?.root ?? null;
    this.current = listing?.current ?? null;
    this.#entries.set(path, listing?.entries ?? []);
  }
}
