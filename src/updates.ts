/** What the app knows about a newer version. src-tauri/src/updates.rs has the same list. */
export type UpdateState =
  | { readonly kind: "idle" | "checking" | "current" }
  | {
      readonly kind: "available";
      readonly version: string;
      /** What is new, a line each. */
      readonly notes: readonly string[];
      /** What puts it in place: the app, a package manager, or the user from its page. */
      readonly way: "itself" | "package" | "page";
    }
  | { readonly kind: "downloading"; readonly version: string; readonly percent: number | null }
  | { readonly kind: "installing"; readonly version: string }
  | { readonly kind: "ready"; readonly version: string; readonly notes: readonly string[] }
  | { readonly kind: "failed"; readonly version: string | null; readonly reason: string };

/** Where a version's notes and downloads are. */
export function releasePage(version: string): string {
  return `https://github.com/tyldra/markyn/releases/tag/v${encodeURIComponent(version)}`;
}

/** One line about where things stand, for the settings. */
export function describeUpdate(state: UpdateState, regularly: boolean): string {
  switch (state.kind) {
    case "idle":
      return regularly
        ? "Markyn asks GitHub once an hour."
        : "Markyn asks GitHub only when you press this.";
    case "checking":
      return "Asking GitHub…";
    case "current":
      return "This is the newest version.";
    case "available":
      return `Version ${state.version} is out.`;
    case "downloading":
      return `Downloading version ${state.version}${state.percent === null ? "…" : `, ${state.percent}%`}`;
    case "installing":
      return `Installing version ${state.version}…`;
    case "ready":
      return `Version ${state.version} is ready.`;
    case "failed":
      return state.reason;
  }
}
