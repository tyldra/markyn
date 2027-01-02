# Development notes

The commands beyond `./scripts/check.sh`, and where things are. Start with
[CONTRIBUTING.md](../CONTRIBUTING.md).

## Commands

| Command | What it does |
| --- | --- |
| `bun run demo [file.md]` | Runs the app with temporary settings |
| `MARKYN_FILE=demo/README.md bun run dev` | Runs only the page, in a browser at `http://127.0.0.1:5317`. It cannot save |
| `bun run app` | Runs the app with live reload and your real settings, unless `MARKYN_CONFIG_DIR` names another folder |
| `bun test` | Page tests |
| `bun run fix` | Fixes formatting |
| `scripts/smoke.sh file.md dark` | Opens a file in the real app without a window and reports what loaded |
| `scripts/check.sh page` | One part of the checks: `page`, `rust`, `app` or `scripts` |
| `scripts/ci-scope.sh areas origin/main` | Which parts CI will run for your branch |

CI runs the parts a change needs: the page on Linux, and the Rust side on Linux, macOS and Windows.

The `scripts` part needs [ShellCheck](https://www.shellcheck.net),
[actionlint](https://github.com/rhysd/actionlint) and [zizmor](https://docs.zizmor.sh). Without them,
run `scripts/check.sh page rust app`.

## How it fits together

- `src/`: the page. [CodeMirror 6](https://codemirror.net) holds the Markdown text itself, and
  `src/preview/` only decorates it. Nothing converts the document to another form and back; that is
  what keeps files unchanged.
- `src/bridge.ts`: every call between the page and the app.
- `src-tauri/`: the app in Rust. Files, the customization folder, menus and windows.
- `src/commands.json`: every command and default shortcut, read by both.
- `public/themes/`: the built-in themes, listed in `src/themes.ts`.
