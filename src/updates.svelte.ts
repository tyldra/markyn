const LATEST = "https://api.github.com/repos/tyldra/markyn/releases/latest";
const RELEASES = "https://github.com/tyldra/markyn/releases";

export type UpdateState =
  | { readonly kind: "idle" | "checking" | "current" | "unreleased" }
  | { readonly kind: "available"; readonly version: string; readonly url: string }
  | { readonly kind: "failed"; readonly reason: string };

/** Whether a version such as 1.10.0 comes after another. One with a suffix is not finished. */
export function isNewer(version: string, than: string): boolean {
  const read = (text: string) => {
    const [, numbers = "", suffix] = /^v?(\d+(?:\.\d+)*)(-.+)?/.exec(text) ?? [];
    return { numbers: numbers.split(".").map(Number), finished: suffix ? 0 : 1 };
  };
  const [a, b] = [read(version), read(than)];
  for (let index = 0; index < Math.max(a.numbers.length, b.numbers.length); index++) {
    const step = (a.numbers[index] ?? 0) - (b.numbers[index] ?? 0);
    if (step !== 0) return step > 0;
  }
  return a.finished > b.finished;
}

/** What GitHub's answer means for this version. */
export function readRelease(release: unknown, version: string): UpdateState {
  const { tag_name: tag, html_url: page } = (release ?? {}) as Record<string, unknown>;
  if (typeof tag !== "string" || !/^v?\d/.test(tag)) {
    return { kind: "failed", reason: "GitHub's answer was not understood" };
  }
  if (!isNewer(tag, version)) return { kind: "current" };
  const url = typeof page === "string" && page.startsWith(`${RELEASES}/`) ? page : RELEASES;
  return { kind: "available", version: tag.replace(/^v/, ""), url };
}

/** Asks GitHub for the newest version, only when the user wants to know. */
export class Updates {
  state: UpdateState = $state.raw({ kind: "idle" });
  readonly #version: string;

  constructor(version: string) {
    this.#version = version;
  }

  async check(): Promise<void> {
    if (this.state.kind === "checking") return;
    this.state = { kind: "checking" };
    this.state = await this.#ask().catch(
      (): UpdateState => ({ kind: "failed", reason: "GitHub could not be reached" }),
    );
  }

  async #ask(): Promise<UpdateState> {
    const response = await fetch(LATEST, {
      headers: { Accept: "application/vnd.github+json" },
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404) return { kind: "unreleased" };
    if (!response.ok) return { kind: "failed", reason: `GitHub answered ${response.status}` };
    return readRelease(await response.json(), this.#version);
  }
}
