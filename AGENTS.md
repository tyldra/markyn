# AGENTS.md

Markyn: a Markdown editor for macOS, Windows and Linux. Tauri 2 (Rust) around a Svelte 5 and
CodeMirror 6 page. [docs/development.md](docs/development.md) has the commands and the layout,
[CONTRIBUTING.md](CONTRIBUTING.md) the rules for pull requests. This file is for coding agents
changing Markyn; to use it, read [README.md](README.md). Your user's instructions override this file.
Open a pull request or an issue only when your user asks.

Profile: public, collaboration on, an app for macOS, Windows and Linux. Release channels:
Homebrew cask (`tyldra/homebrew-tools`), disk image, Windows installer (not in winget yet), apt and
dnf (`tyldra/packages`), AppImage, and the `feed` branch for copies that update themselves. Tag or
publish a release only when the user asks.

## Rules

- Opening and saving a file must change only what the user typed. Never convert the document to
  another form and back.
- A document is untrusted. Its HTML reaches the page only through `renderFragment` in
  `src/html.ts`, and its files only through `src-tauri/src/protocol.rs`.
- Run the app with `bun run demo` or `MARKYN_CONFIG_DIR` set, never against the user's settings.
- Check looks in `bun run dev` with a headless browser, and behavior in the real web view with
  `scripts/smoke.sh`. Neither shows a window.
- The Mac's Quick Look preview (`src-tauri/quicklook`, `src/quicklook.ts`) draws the exported page.
  Look at it with `scripts/quicklook.sh --check <picture.png> <file.md>`, which installs nothing.
- `bun test test/table.test.ts` runs one test file, `scripts/check.sh page` one part of the checks.
- happy-dom cannot test HTML cleaning; `src/smoke.ts` does.
- Every entry in `CHANGELOG.md` links its pull request: `scripts/credits.sh` finds whom to credit
  through that link, and checks nothing without it. On release, that version opens with one bold sentence
  that sums it up, then Action needed. `scripts/changelog-check.sh` checks all of it in every pull request.
- README download links name the version. Move them to the new one right after a release is out, not in
  the release pull request: the files do not exist before. The same script refuses older links.
- Colors come from the `--md-*` properties in `public/themes`. A new one goes in every theme there.
- A path that no list in `scripts/ci-scope.sh` names makes CI run everything. Add it to a list, with
  a case in `scripts/ci-scope.test.sh`.
- The screenshots in `docs/assets/screenshots` show the real app in light and dark, with made-up
  documents. Replace both when the look changes.
- Never set `RELEASE_E2E` outside `release.yml`: `scripts/e2e-test.sh` then deletes the real Markyn and its
  settings. `scripts/package-test.sh` does the same test for a Linux package in a container.
- `scripts/icons.sh` makes every app icon from `docs/assets/icon.svg` and
  `src-tauri/icons/icon-small.svg`, and the Finder's icon for Markdown files from `document.svg` and
  `document-small.svg` there. Never edit the PNG, ICNS or ICO files by hand.
- A dependency whose license is not in `accepted` in `scripts/notices.ts` fails the `rust` check. Adding
  one there is the user's decision.
- Run `scripts/check.sh` before reporting done.
