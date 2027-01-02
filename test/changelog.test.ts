import { expect, test } from "bun:test";
import { firstSentence, releaseNotes } from "../src/changelog";

const changelog = `# Changelog

## [Unreleased]

- Not out yet.

## [1.1.0] - 2026-12-20

### Action needed

Keep [version 1.0.0](https://example.com) on
macOS 15.

### Added

- Every download carries \`LICENSE.txt\`. They are
  beside it. ([#1](https://example.com/1), reported by @someone in #2)
  - A detail of it.
- **Themes.** In every color. ([#3](https://example.com/3))
- **Settings → Look** has them. ([#3](https://example.com/3))

## [1.0.1] - 2026-12-10

**One fix.**

### Action needed

None.

### Fixed

- One fix, longer.

[Unreleased]: https://example.com
`;

test("one version reads as plain lines", () => {
  expect(releaseNotes(changelog, "1.1.0")).toEqual({
    summary: null,
    action: "Keep version 1.0.0 on macOS 15.",
    changes: ["Every download carries LICENSE.txt.", "Themes.", "Settings → Look has them."],
  });
  expect(releaseNotes(changelog, "1.0.1")).toEqual({
    summary: "One fix.",
    action: null,
    changes: [],
  });
  expect(releaseNotes(changelog, "1.1")).toBeNull();
});

test("highlights stand for the whole release", () => {
  const text = "## [2.0.0]\n\n### Highlights\n\n- A\n- B\n\n### Added\n\n- C";
  expect(releaseNotes(text, "2.0.0")?.changes).toEqual(["A", "B"]);
});

test("a line from the list of versions loses where it came from", () => {
  expect(firstSentence("Version 0.5.1 keeps a file open. It did not. (#46)")).toBe(
    "Version 0.5.1 keeps a file open.",
  );
});

test("every release of Markyn has something to show, without leftover Markdown", async () => {
  const real = await Bun.file(new URL("../CHANGELOG.md", import.meta.url)).text();
  const versions = [...real.matchAll(/^## \[(\d+\.\d+\.\d+)\]/gm)].map((match) => match[1] ?? "");
  expect(versions.length).toBeGreaterThan(2);
  for (const version of versions) {
    const notes = releaseNotes(real, version);
    const lines = [notes?.summary, notes?.action, ...(notes?.changes ?? [])].filter(
      (line) => typeof line === "string",
    );
    expect(lines).not.toBeEmpty();
    for (const line of lines) {
      expect(line.length).toBeWithin(1, 401);
      expect(line).not.toMatch(/\]\(|\*\*|`/);
    }
  }
});
