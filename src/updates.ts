/** What the app knows about a newer version. src-tauri/src/updates.rs has the same list. */
export type UpdateState =
  | { readonly kind: "idle" | "checking" | "current" }
  | {
      readonly kind: "available";
      readonly version: string;
      /** This copy can replace itself. */
      readonly itself: boolean;
      /** What updates it otherwise, when a package manager does. */
      readonly command: string | null;
    }
  | { readonly kind: "downloading"; readonly version: string; readonly percent: number | null }
  /** Goes in when the app quits. */
  | { readonly kind: "ready"; readonly version: string }
  | { readonly kind: "failed"; readonly reason: string };

/** The page of a version, which lists its changes and downloads. */
export function releasePage(version: string): string {
  return `https://github.com/tyldra/markyn/releases/tag/v${encodeURIComponent(version)}`;
}

/** One line about where things stand. */
export function describeUpdate(state: UpdateState, daily: boolean): string {
  switch (state.kind) {
    case "idle":
      return daily
        ? "Markyn asks GitHub once a day, and installs nothing until you say so."
        : "Markyn asks GitHub only when you press this.";
    case "checking":
      return "Asking GitHub…";
    case "current":
      return "This is the newest version.";
    case "available":
      if (state.itself) return `Version ${state.version} is out.`;
      return state.command
        ? `Version ${state.version} is out. This copy updates with your package manager:`
        : `Version ${state.version} is out. Its page has the downloads.`;
    case "downloading":
      return `Downloading version ${state.version}${state.percent === null ? "…" : `, ${state.percent}%`}`;
    case "ready":
      return `Version ${state.version} is ready. It goes in when you quit.`;
    case "failed":
      return state.reason;
  }
}
