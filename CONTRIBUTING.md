# Contributing to Markyn

Bug reports, ideas, themes and pull requests are welcome.

## Before you start

- The [Code of Conduct](CODE_OF_CONDUCT.md) applies everywhere the project operates.
- Search the [existing issues](https://github.com/tyldra/markyn/issues) first.
- For more than a small fix, open an issue and agree on the approach before writing code.
- Report security problems through [SECURITY.md](SECURITY.md), never in public.

## Set up

Install [Bun](https://bun.sh), [Rust](https://rustup.rs) and
[Tauri's system packages](https://tauri.app/start/prerequisites/). Then:

```sh
git clone https://github.com/tyldra/markyn.git
cd markyn
bun install
bun run demo
```

| Command | What it does |
| --- | --- |
| `bun run demo [file.md]` | Runs the app with temporary settings |
| `MARKYN_FILE=demo/README.md bun run dev` | Runs only the page, in a browser at `http://127.0.0.1:5317`. It cannot save |
| `bun test` | Page tests |
| `bun run fix` | Fixes formatting |
| `scripts/smoke.sh file.md dark` | Opens a file in the real app without a window and reports what loaded |
| `scripts/check.sh` | Everything CI runs. One part: `scripts/check.sh page`. CI runs the parts your change needs: the page on Linux, and the Rust side on Linux, macOS and Windows |
| `scripts/ci-scope.sh areas origin/main` | Which parts CI will run for your branch |

`bun run app` runs the app with live reload, but with your real Markyn settings. Set
`MARKYN_CONFIG_DIR` to a folder of your own to keep them apart.

The `scripts` part of the check needs [ShellCheck](https://www.shellcheck.net),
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

## Make a change

1. Fork the repository, branch from `main` and keep to one purpose.
2. Add a test that fails without the change.
3. For anything visible, add before and after screenshots, light and dark.
4. Add a line to `CHANGELOG.md` under Unreleased when users will notice. Say what they now see, and link
   your pull request once it has a number: the release finds whom to credit through that link. CI asks for
   the line on every `feat`, `fix` and `perf`. If users will not notice, put `No changelog:` and the reason
   on a line of the description instead.
5. Run `scripts/check.sh`.
6. Open a pull request and fill in its template. Link the issue with `Closes #<number>`.

Pull requests are squash merged, so the title becomes the commit subject. Write it as a
[Conventional Commit](https://www.conventionalcommits.org), such as
`fix(tables): keep the cursor in its cell`: one change, imperative, lowercase, no period, at most 64
characters. The types are `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`,
`chore` and `revert`; `!` marks a breaking change.

Every required check must pass. You are responsible for every line you submit, whatever tools you
used: read it, test it and be able to explain it.

## Files only maintainers change

A pull request from anyone not in [`.github/MAINTAINERS`](.github/MAINTAINERS) fails the
`protected-files` check when it touches one of these. Open an issue describing the change instead.

- `.github/`, the license, and the policy files such as this one.
- `AGENTS.md` and other agent instructions or settings.
- The scripts that decide what CI checks.
- The scripts and folders that build, sign and list a release, the disk image and the Quick Look
  preview included.
- `src-tauri/tauri.conf.json` and `src-tauri/capabilities/`, which decide what the app may do.

The exact list is in [`pull-requests.yml`](.github/workflows/pull-requests.yml), under `protected()`.

## License

Contributions are under the project's [Apache-2.0 license](LICENSE). Submit only work you have the
right to license that way.
