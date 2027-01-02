# Contributing to Markyn

People open the only copy of their notes in Markyn. Saving may change the lines they edited and
nothing else, and a change that breaks that is not merged, whatever else it does.

## Bug reports help most

Use the [bug form](https://github.com/tyldra/markyn/issues/new/choose) and include the smallest
piece of Markdown that still shows the problem. One problem per issue. If it is already reported,
add what you saw there instead.

## Pull requests

Send one for a bug you hit, or for a theme. Open an issue and wait for a yes before a new feature, a
new dependency, or changing how something already behaves.

A pull request can follow every rule here and still be closed.

## Write it yourself

Use whatever tools you like. You answer for every line: read it, run it and be able to explain it.
Write the issue, the description and your replies yourself, and keep them short; translation help is
fine. These are closed without a long explanation: a problem you never hit or reproduced, code you
can't explain, and anything an unattended agent opened.

## Set up

Install [Bun](https://bun.sh), [Rust](https://rustup.rs) and [Tauri's system
packages](https://tauri.app/start/prerequisites/).

```sh
git clone https://github.com/tyldra/markyn.git
cd markyn
bun install
./scripts/check.sh
```

`./scripts/check.sh` runs what CI runs; add a name, such as `page`, for one part.
[docs/development.md](docs/development.md) has the other commands and says where things are.

### Keep your own settings out of it

`bun run demo` runs the app with temporary settings. `bun run app` reloads as you work but uses your
real ones, unless `MARKYN_CONFIG_DIR` names another folder.

## The change

- Branch from `main`, one purpose.
- Add a test that fails without the change, or say why there is none.
- For anything visible, show before and after, light and dark.
- If users will notice, add a line to `CHANGELOG.md` under Unreleased: what they now see ("Exports
  no longer drop images", not "fix buffer reuse"), ending in the pull request link. CI asks for it
  on every `feat`, `fix` and `perf`; if users won't notice, write `No changelog: <reason>` in the
  description.
- Title it `type(scope): summary`, such as `fix(tables): keep the cursor in its cell
  `: one change by its effect, lowercase, at most 64 characters. It becomes the commit. The types are `feat`, `fix
  `, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore` and `revert`; `!` marks a
  breaking change ([Conventional Commits](https://www.conventionalcommits.org/)).
- Link the issue with `Closes #<number>`, `Refs` for part of it, or `Based on` when you continue
  someone's pull request. The release credits people from these links.

## Files only maintainers change

The `protected-files` check fails a pull request from anyone not in
[`.github/MAINTAINERS`](.github/MAINTAINERS) that touches `.github/`, the license and policy files,
agent instructions, what the app is allowed to do (`src-tauri/tauri.conf.json`,
`src-tauri/capabilities/`), or the scripts that check, build and release. Open an issue instead. The
exact list is in [`pull-requests.yml`](.github/workflows/pull-requests.yml).

## Conduct, security, license

The [Code of Conduct](CODE_OF_CONDUCT.md) applies. Report security problems as
[SECURITY.md](SECURITY.md) says. Contributions are under [Apache-2.0](LICENSE); send only work you
have the right to license that way.
