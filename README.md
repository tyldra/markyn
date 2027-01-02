<p align="center">
  <img src="docs/assets/icon.svg" alt="" width="112" height="112">
</p>

<h1 align="center">Markyn</h1>

<p align="center">
  <strong>A Markdown editor that formats as you type and never rewrites your files</strong>
</p>

<p align="center">
  <a href="https://github.com/tyldra/markyn/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/tyldra/markyn/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/tyldra/markyn/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/tyldra/markyn"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/tyldra/markyn"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="docs/customization.md">Customize</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/page-dark.png">
    <img alt="Markyn with a travel plan open: a heading, a tip, a table and a task list drawn as a finished page, with stars around the bold words where the cursor is and the folder's files at the side" src="docs/assets/screenshots/page-light.png" width="880">
  </picture>
</p>

---

Open a Markdown file and you get the finished page, ready to type in. The symbols show up only where
your cursor is, and `⌘/` (`Ctrl+/` on Windows and Linux) switches the whole file to source and back.

Saving changes only what you typed. Fix one line, and Git shows one changed line.

Markyn is free and open source, for macOS, Windows and Linux.

## Install

### macOS

For macOS 26 or later, on Apple silicon and Intel.

```sh
brew install --cask tyldra/tools/markyn
```

Or download the [disk image](https://github.com/tyldra/markyn/releases/download/v1.2.0/markyn-1.2.0-macos.dmg) (`.dmg`). The first
time you open it, macOS stops it: close the message, then choose **Open Anyway** in **System
Settings → Privacy & Security**.

Markyn updates itself, also when Homebrew installed it.

### Windows

For Windows 10 or later, on Intel or AMD. A preview: it passes the same tests, but has had little real
use. Please [report](https://github.com/tyldra/markyn/issues/new/choose) what does not work.

Download the [installer](https://github.com/tyldra/markyn/releases/download/v1.2.0/markyn-1.2.0-windows-x86_64-setup.exe) (`.exe`). If you see
"Windows protected your PC", choose **More info**, then **Run anyway**. Markyn updates itself.

### Linux

For Intel or AMD and for ARM. A preview, like Windows.

**Debian and Ubuntu**

```sh
sudo install -d -m 0755 /etc/apt/keyrings
curl -fsSL https://tyldra.github.io/packages/tyldra.asc |
  sudo tee /etc/apt/keyrings/tyldra.asc >/dev/null
curl -fsSL https://tyldra.github.io/packages/tyldra.sources |
  sudo tee /etc/apt/sources.list.d/tyldra.sources >/dev/null
sudo apt update && sudo apt install markyn
```

**Fedora**

```sh
sudo curl -fsSLo /etc/yum.repos.d/tyldra.repo https://tyldra.github.io/packages/tyldra.repo
sudo dnf install markyn
```

**Any other:** download the AppImage for [Intel or AMD](https://github.com/tyldra/markyn/releases/download/v1.2.0/markyn-1.2.0-linux-x86_64.AppImage) or
[ARM](https://github.com/tyldra/markyn/releases/download/v1.2.0/markyn-1.2.0-linux-aarch64.AppImage), then
allow it to run:

```sh
chmod +x markyn-*.AppImage
```

It uses the desktop's own graphics libraries. A bare Debian or Ubuntu system needs them first:

```sh
sudo apt install libegl1 libgles2
```

apt and dnf update Markyn with the system, or when you choose **Update and Restart** in Markyn. The
AppImage updates itself.

<details>
<summary>Check a download</summary>

GitHub Actions builds every file from the version's tag. This shows that yours is one of them:

```sh
gh attestation verify <file> --repo tyldra/markyn
```

</details>

## Features

- **Small Git diffs.** Saving leaves line endings, table spacing and list markers as they were.
- **GitHub's Markdown, and more.** Tables, task lists, alerts, footnotes, code colors, HTML and
  `<picture>` images that follow light and dark, plus math and Mermaid diagrams.
- **Tables and properties as fields.** Type in table cells, tick boxes, and change the properties
  between `---` as text, dates and tags. Typing `/` on an empty line lists what you can insert.
- **Folders and the Finder.** The sidebar lists a folder's files, and `⌘⇧O` (`Ctrl+Shift+O`) opens one by
  name. On a Mac, pressing Space on a file in the Finder shows the same finished page, in your theme.
- **Images and export.** Paste or drop an image and it is saved beside the document. Export a PDF
  or one HTML file with everything in it. With [Pandoc](https://pandoc.org) installed, also Word,
  OpenDocument, EPUB, LaTeX and more.
- **Themes, fonts and shortcuts.** 15 themes, each light and dark, any installed font, every shortcut,
  and [your own themes, styles and icons](docs/customization.md).

<table>
  <tr>
    <td align="center" valign="top" width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/source-dark.png">
        <img alt="The same travel plan as Markdown source with colored symbols" src="docs/assets/screenshots/source-light.png" width="420">
      </picture><br>
      <b>Source</b><br>
      <sub>The same file with every symbol, one shortcut away.</sub>
    </td>
    <td align="center" valign="top" width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/math-dark.png">
        <img alt="A page with an equation, a flowchart and a block of Python code" src="docs/assets/screenshots/math-light.png" width="420">
      </picture><br>
      <b>Math, diagrams and code</b><br>
      <sub>Drawn in the page, in the theme’s colors.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/look-dark.png">
        <img alt="The Look panel beside a document, with its list of themes open above the fonts and page sizes" src="docs/assets/screenshots/look-light.png" width="420">
      </picture><br>
      <b>Look</b><br>
      <sub>Change the theme, fonts and page beside your own text.</sub>
    </td>
    <td align="center" valign="top" width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/themes-dark.png">
        <img alt="The settings, showing a preview of each of the 15 dark or light themes" src="docs/assets/screenshots/themes-light.png" width="420">
      </picture><br>
      <b>Themes</b><br>
      <sub>15 families, each for light and for dark.</sub>
    </td>
  </tr>
</table>

## Files

Markyn opens `.md`, `.markdown`, `.mdown`, `.mkd` and `.mdx`, and `.txt` as Markdown. In MDX files,
components and imports show as code and never run. When another program changes an open file, the
page updates; if you have unsaved changes, Markyn asks which version to keep.

## Privacy and safety

There is no account or telemetry. The only thing Markyn loads from the web by itself is the images,
video and audio a document links to, and one setting stops the images. Once an hour it also asks GitHub
for the newest version number. That sends nothing about you, installs nothing until you say so, and
can be turned off in **Settings → About**.

A document is untrusted: its HTML is cleaned, and it cannot run code or read your other files.
[SECURITY.md](SECURITY.md) says what is protected and how to report a problem.

## Uninstall

Open **Settings → About → Uninstall Markyn…**. It lists what goes before it removes anything, and
your documents and their pictures stay. With Markyn closed, `markyn --uninstall` does the same in a
terminal. This is everything Markyn adds:

| What | macOS | Windows | Linux |
| --- | --- | --- | --- |
| Settings, shortcuts, recent files, themes, styles and icons | `~/Library/Application Support/Markyn` | `%APPDATA%\Markyn` | `~/.config/Markyn` |
| The app | `Markyn.app`, or Homebrew's copy of it | The folder `%LOCALAPPDATA%\Markyn` and its entry in **Installed apps** | The AppImage, or the package and Tyldra's repository when nothing else comes from it |
| Its place on the desktop | The Dock | The Start menu, desktop and taskbar | GNOME's dock and the default apps |
| What the system keeps for it | `com.tyldra.markyn` in `WebKit`, `Caches`, `HTTPStorages`, `Preferences` and `Saved Application State` of `~/Library`, and an empty `Containers/com.tyldra.markyn.preview` | `%LOCALAPPDATA%\com.tyldra.markyn` | `~/.local/share/com.tyldra.markyn` and `~/.cache/com.tyldra.markyn` |

The settings folder goes to the Trash, so themes you made can be taken back. A copy run from source
uses the name `markyn` for what the system keeps.

## Contributing

Bug reports, ideas, themes and pull requests are welcome. To try the newest code, you need
[Bun](https://bun.sh), [Rust](https://rustup.rs) and
[Tauri's system packages](https://tauri.app/start/prerequisites/):

```sh
git clone https://github.com/tyldra/markyn.git
cd markyn
bun install
bun run demo
```

The demo opens a copy of the sample folder with temporary settings. It installs nothing, and quitting
removes the copy. [CONTRIBUTING.md](CONTRIBUTING.md) goes from there to `./scripts/check.sh`, which
runs everything CI does.

## License

[Apache-2.0](LICENSE), copyright Yogesh Prasad. The bundled fonts, Hanken Grotesk and JetBrains
Mono, are under the SIL Open Font License 1.1. The Catppuccin, Dracula, Everforest, GitHub, Gruvbox,
Kanagawa, Nord, Rosé Pine, Solarized and Tokyo Night themes follow the color schemes of those names.
