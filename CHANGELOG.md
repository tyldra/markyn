# Changelog

<!--
Each version's section is its page on GitHub. It opens with one sentence in bold, on one line, that a user
would repeat. Then come Action needed (always there; "None. This release needs no changes from you." when
there is nothing to do), Security, Highlights (3 to 5, only for large releases), Added, Changed, Deprecated,
Removed and Fixed, without the empty ones. Each entry says what people now see and links its pull request.
On release, rename Unreleased to [x.y.z] - YYYY-MM-DD and put an empty Unreleased above it.
scripts/changelog-check.sh and scripts/release-notes.sh check this.
-->

## [Unreleased]

## [1.3.1] - 2027-01-02

**The release page lists each download once, with all checksums in one file.**

### Action needed

None. This release needs no changes from you.

### Changed

- Each download is on the release once, with the version in its name, such as `markyn-1.3.1-macos.dmg`.
  The copies without it, such as `markyn-macos.dmg`, are gone, and links to them no longer work.
  ([#63](https://github.com/tyldra/markyn/pull/63))
- `SHA256SUMS` holds the checksum of every download, in place of a `.sha256` file beside each.
  ([#64](https://github.com/tyldra/markyn/pull/64))

## [1.3.0] - 2027-01-02

**Markyn says what is new after an update, and Enter in a Japanese, Chinese or Korean input method no longer sets off commands.**

### Action needed

None. This release needs no changes from you.

### Added

- Every download carries the licenses of the crates, packages and fonts built into Markyn, in
  `THIRD-PARTY-NOTICES.txt`, and Markyn's own in `LICENSE.txt`. They are in `Contents/Resources` of the Mac
  app, beside the program on Windows, and in `/usr/lib/Markyn` of the Linux packages and the AppImage.
  ([#46](https://github.com/tyldra/markyn/pull/46))
- What's new, after an update: the first time Markyn opens on a new version, a window lists what it
  brings. ([#55](https://github.com/tyldra/markyn/pull/55))

### Changed

- Markyn also looks for a new version each time it opens, not only once an hour.
  ([#55](https://github.com/tyldra/markyn/pull/55))

### Fixed

- With a Japanese, Chinese or Korean input method, the Enter that accepts a word no longer also runs a
  command, chooses a font, creates a file, moves to the next match or leaves a table cell.
  ([#49](https://github.com/tyldra/markyn/pull/49))
- Tab stays in the Rename dialog instead of reaching the window behind it.
  ([#49](https://github.com/tyldra/markyn/pull/49))
- Screen readers announce the messages Markyn shows above a document.
  ([#49](https://github.com/tyldra/markyn/pull/49))
- Switches no longer slide when the system asks for reduced motion.
  ([#49](https://github.com/tyldra/markyn/pull/49))
- An MDX file shows its components as code when it is printed or exported to PDF, HTML, Word,
  OpenDocument, rich text or EPUB. They were missing before.
  ([#50](https://github.com/tyldra/markyn/pull/50))
- On a Mac, a downloaded version also goes in when you choose **Quit Markyn** in the menu or press ⌘Q
  with no window open. ([#51](https://github.com/tyldra/markyn/pull/51))
- A setting changed just before you close the window is kept.
  ([#51](https://github.com/tyldra/markyn/pull/51))
- **Uninstall Markyn…** says so when it cannot list what it would remove, instead of doing nothing.
  ([#51](https://github.com/tyldra/markyn/pull/51))

## [1.2.0] - 2026-12-31

### Action needed

Markyn now needs macOS 26 or later. On macOS 15, keep
[version 1.1.0](https://github.com/tyldra/markyn/releases/tag/v1.1.0) and turn off **Settings → About →
Update automatically**: that version cannot tell that a newer one does not open on your Mac. Windows and
Linux are not affected.

### Changed

- On a Mac, Markyn needs macOS 26 or later.
- Markyn no longer offers a Mac a version that needs a newer macOS than it has.

## [1.1.0] - 2026-12-27

### Action needed

None.

### Added

- A new version is offered in the middle of the window, with what is new. **Update and Restart** does
  the rest in one click and opens your documents again, also for a copy from Homebrew, apt or dnf.
- **Settings → About → Update automatically**, on from the start: a new version downloads by itself
  and goes in when you quit Markyn. Turn it off to be asked first. Copies from apt and dnf always ask,
  as the system wants your password.

### Changed

- Markyn looks for a new version once an hour instead of once a day.

### Fixed

- The space bar previews Markdown files in Finder on every Mac with macOS 15, also without Apple's
  developer tools.
- Uninstalling takes Markyn out of the Dock even when macOS holds on to the folder of its preview.

## [1.0.2] - 2026-12-27

### Action needed

None.

### Fixed

- A window opens in the colors of its theme at once, without turning white first.

## [1.0.1] - 2026-12-27

### Action needed

None.

### Added

- On a Mac, Markdown files have their own icon in the Finder when Markyn is the app that opens them.
- `markyn --uninstall` removes Markyn from a terminal, after it lists what goes.

### Changed

- Line numbers are off until you turn them on in Settings. If you had turned them on or off
  yourself, that stays.
- **Settings → About → Uninstall Markyn…** now removes everything by itself: the icon in the Dock or
  on the taskbar, and copies installed with Homebrew, apt or dnf, which needed a command before. On
  Windows it no longer opens a second window.

### Fixed

- Choosing a theme for the other appearance no longer turns the window light or dark. Only Auto,
  Light and Dark do.
- A look or setting changed twice in a row no longer flips back for a moment.
- The lists of fonts open complete and stay in place, and no longer push the window's title out of
  view.

## [1.0.0] - 2026-12-26

The first version.

### Action needed

None. Windows and Linux are previews: they pass the tests, but have had little real use.

### Editing

- A Markdown file shows as a finished page you type in. Symbols appear only at the cursor, and one
  shortcut switches the whole file to source and back.
- Saving changes only what was typed. Documents can also save by themselves a moment after you stop.
- Tables are edited in place, and the properties between `---` lines are fields.
- Typing `/` on an empty line lists what can be inserted. Code languages, emoji, alerts and links are
  completed as you type.
- Math, Mermaid diagrams, footnotes, highlights, emoji names and `[TOC]` are drawn in the page.
- Holding ⌘ or Ctrl and clicking opens links, also in tables and HTML. Resting the mouse on a link or
  footnote shows where it leads or what it says.
- A find bar counts matches and marks the current one.
- Line numbers count every line, level with its text. The title bar counts lines and words.

### Files

- A sidebar shows the files of a folder and the outline of a document. Open Quickly finds a file by
  name, and Open Recent lists the files and folders opened last.
- On a Mac, pressing Space on a file in the Finder shows it as a finished page, in the theme and fonts
  chosen in Markyn.
- MDX files open with their components, imports and expressions shown as code. Folders can show
  `.txt` files too.
- Pasted and dropped images are saved beside the document. One dragged out of a web page is linked
  where it is.
- A document exports to PDF and to HTML with or without styles. With Pandoc installed, it also exports
  to Word, OpenDocument, rich text, EPUB, LaTeX, reStructuredText, MediaWiki and Textile.
- Exports are sharp in print. Text, formulas and diagrams stay shapes in PDF and HTML, and Word gets
  diagrams and SVG pictures at four times their size.
- The File menu duplicates, renames and moves a document, shows it in its folder or moves it to the
  Trash, and Save All saves every window. The Mac menus have icons.
- Markyn looks for a new version once a day and asks before it installs one. It goes in when you quit,
  or when you choose to restart. One setting turns the daily look off, and copies from a package
  manager are told its command instead.
- Uninstall Markyn lists everything the app added and removes it. Your documents stay.

### Look

- 15 themes, each light and dark. The text of every one meets the same contrast floor.
- The Look panel changes the theme, fonts and page beside your text. A settings page holds every
  choice and records shortcuts as you press them.
- The text and the page grow with the window, from a small laptop to a very wide screen. The page can
  also have a fixed width or fill the window.
- Your own themes, `user.css` and SVG icons can change every part of the window.

[Unreleased]: https://github.com/tyldra/markyn/compare/v1.3.1...HEAD
[1.3.1]: https://github.com/tyldra/markyn/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/tyldra/markyn/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/tyldra/markyn/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/tyldra/markyn/compare/v1.0.2...v1.1.0
[1.0.2]: https://github.com/tyldra/markyn/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/tyldra/markyn/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/tyldra/markyn/releases/tag/v1.0.0
