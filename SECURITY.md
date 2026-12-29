# Security Policy

## Supported versions

| Version | Supported |
|---|---|
| 0.5.x (preview) | ✅ |
| Older previews | ❌ — please update to the latest release |

## Reporting a vulnerability

Please **do not** open a public issue for a security problem, and never attach
personal footage, API keys, or saved projects to a report.

Use GitHub's private reporting instead:
**Security tab → Report a vulnerability** on this repository.
If that option is not available, open a minimal issue saying only that you
have a security report and wait for a private channel — do not include details.

Include, if you can: app version, Windows version, what an attacker could do,
and the smallest steps that reproduce it (with sample files you created for
the report, not private media).

## How Hey Nerd Edits protects you

- **Local-first:** editing, transcription, and reference analysis run on your
  PC. Media processing uses local FFmpeg/FFprobe.
- **No telemetry:** the app does not send analytics or usage tracking.
- **Your API key stays yours:** if you paste a Gemini API key, it is kept in
  memory for the session, shown in a password field, and only sent to the
  provider after you confirm a request. It is not written to local storage.
- **Confirm before sending:** tools that can send text or frames to an AI
  provider ask first, and offer a "stay local" option.
- **Strict webview policy:** the Tauri app ships a restrictive Content
  Security Policy, minimal window/event permissions, and an asset protocol
  with an empty default scope.
- **Verified downloads:** release files include `SHA256SUMS.txt`. Optional
  tool downloads come from their official sources (Microsoft WebView2,
  gyan.dev FFmpeg builds, PyPI, Hugging Face, ModelScope, python.org) and
  setup verifies hashes where the upstream provides them.

## Known limitations

- Windows builds are currently **unsigned**, so SmartScreen may warn on first
  run. Download only from this repository's Releases page and verify the
  SHA256 hash before running.
- This is preview software. Review edits, transcripts, and masks before
  sharing a finished video, especially when hiding private details.
- Never share a working copy containing a `Workspace` folder, personal
  footage, keys, or saved projects.
