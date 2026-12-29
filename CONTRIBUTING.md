# Contributing to Hey Nerd Edits

Thanks for helping make a local-first creator tool better. 🎬

## Before you start

- Search existing [issues](https://github.com/justsober/hey-nerd-edits/issues)
  before opening a new one.
- For security problems, follow [SECURITY.md](SECURITY.md) — never post keys,
  personal footage, or saved projects in an issue or pull request.
- Small, focused pull requests are much easier to review than large ones.

## Ways to contribute

- 🐛 **Bug reports** — use the bug report template; include app version,
  Windows version, and exact steps.
- 💡 **Feature ideas** — use the feature template; explain the creator
  workflow it improves, not just the button you want.
- 📖 **Docs** — install steps, guides, and screenshots help every new user.
- 🧪 **Testing** — try the latest release on a clean Windows PC and report
  what the first-run setup felt like.

## Development

See [docs/development.md](docs/development.md) for build setup. The stack is
React + TypeScript in a Tauri (Rust) shell, with local FFmpeg/FFprobe for
media work.

Ground rules that keep the project trustworthy:

1. **Local-first by default.** New features must work offline unless the user
   explicitly chooses an online provider, with a clear confirmation first.
2. **No telemetry, no silent uploads.** Ever.
3. **Secrets stay in memory.** Never persist API keys to disk or local storage.
4. **Least privilege.** Don't widen Tauri permissions, CSP, or asset scope
   without explaining why in the pull request.
5. **Respect licenses.** New dependencies and downloaded tools need their
   license noted in [docs/third-party.md](docs/third-party.md).

## Pull requests

- Describe what changed and how you tested it.
- Keep generated files, binaries, installers, and personal media out of git.
- Update docs/README when behaviour or install steps change.
