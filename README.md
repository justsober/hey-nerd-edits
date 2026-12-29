<div align="center">

# 🎬 Hey Nerd Edits

### Cut it. Caption it. Understand why it works.

<img src="docs/assets/banner.svg" alt="Hey Nerd Edits workflow: cut, caption, reverse-engineer references, erase details, make memes, and plan posts — locally on Windows" width="100%">

**A local-first Windows video editor and creator workspace** for cutting footage,
studying reference edits, making memes, and planning short videos —
without uploading your footage to someone else's cloud.

[![Release](https://img.shields.io/github/v/release/justsober/hey-nerd-edits?label=release)](https://github.com/justsober/hey-nerd-edits/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Platform: Windows x64](https://img.shields.io/badge/platform-Windows%20x64-blue.svg)](#install)
[![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri%20%2B%20React%20%2B%20Rust-orange.svg)](docs/development.md)

**Current preview: 0.5.2 · Windows x64**

[⬇️ Install](#install) · [🧭 Take the tour](#take-the-tour) · [💡 Use cases](#use-cases) · [📖 Guide](docs/guide.md) · [🛠️ Build from source](docs/development.md)

</div>

---

## Why Hey Nerd Edits?

Most creator tools make you choose: a heavy pro editor, or a cloud tool that
wants your footage, your account, and a subscription. Hey Nerd Edits is the
third option — a focused desktop workspace that runs **on your PC**, processes
media **locally with FFmpeg/FFprobe**, and keeps your projects in a local
workspace you control.

- 🔒 **Local-first** — editing, transcription, and analysis run on your machine.
- ⚡ **Fast to open, fast to cut** — press **Ctrl+K** and jump straight to any tool.
- 🧠 **Learn from references** — break down a video's cuts, timing, colours, and framing.
- 🧩 **One workspace** — cuts, captions, memes, carousels, hooks, and scheduling together.

> ⚠️ This is a **preview build** (0.5.2). Windows builds are currently unsigned,
> so Windows may show a SmartScreen prompt. Verify your download against
> `SHA256SUMS.txt` on the release page, and always review edits, transcripts,
> and masks before sharing a finished video.

## Use cases

| You want to… | Use this | What happens |
|---|---|---|
| Trim a long recording into a tight clip | **Video Cut** | Mark a range on the waveform, cut or protect it, undo freely, export MP4 |
| Remove dead air automatically | **Auto Trim** | Pauses are found for you — you review before anything is applied |
| Hide a private detail on screen | **Magic Eraser** | Draw a region, blend small areas or solid-cover sensitive ones, track movement over time |
| Delete a spoken phrase | **Speech** | Pick words from a local transcript and cut the matching picture + sound |
| Understand why a reference edit works | **Reverse Engineer** | Estimate cuts and timing, save the style, export a shot list |
| Add captions to a Reel/Short | **Captions** | Edit timed text or transcribe locally; export SRT or burn captions in |
| Make a meme or carousel post | **Memes / Carousel builder** | Solo or Split layouts; numbered slides plus a caption file |
| Plan what to post next | **Hook bank / Trial reels / Schedule** | Save openings, compare versions, plan dates in your local workspace |

## Install

Pick **one** download from the [**Releases**](https://github.com/justsober/hey-nerd-edits/releases) page:

| Option | Best for | How |
|---|---|---|
| **Setup.exe** (installer) | Most people | Download, open it, follow the tool setup prompts, launch from Start/desktop |
| **Portable.zip** | USB drive / no-install | Extract the **entire** ZIP to a writable folder, run **SetupTools.exe**, then open **Hey Nerd Edits.exe** |

Then:

1. Open **Settings** (Ctrl+,) and check **Tools & storage**.
2. Optional speech and vision tools may need an internet connection during first setup. The video engine download is about 114 MB if FFmpeg/FFprobe are missing.
3. Choose **New idea**, or press **Ctrl+K** to search every tool.

Stuck? See [installation and troubleshooting](docs/installation.md).

## Take the tour

<details>
<summary><b>✂️ Cut a video</b></summary>

Open **Video Cut** and choose a recording. Drag across the waveform, or use
**I** and **O** to mark a range. Press **X** to cut or **P** to protect it, and
**Ctrl+Z** to undo. **Auto Trim** finds pauses you can review before applying.
Save a project to keep the edit adjustable, or export an MP4 to share.

</details>

<details>
<summary><b>🪄 Remove a visible detail or a spoken phrase</b></summary>

Open **Magic Eraser** and draw a picture region. **Blend** works for small
areas; **Solid cover** is better for hiding private details. Set the time
range and review every affected frame. For movement, add positions at
different times and check the path. In **Speech**, select a time range or
words from a local transcript, then cut the corresponding picture and sound.

</details>

<details>
<summary><b>🔍 Study a reference with Reverse Engineer</b></summary>

Choose a scan mode before selecting your video. **Quick** estimates cuts at
6 fps. **Precise** measures timing at 30 fps. **Detailed** also checks local
vision samples and needs optional tools. Save a style to reuse its colours
and framing, or export the shot list. Short shots can be missed in Quick mode.

</details>

<details>
<summary><b>💬 Make captions, memes, and slides</b></summary>

Use **Captions** to edit timed text or transcribe locally; export SRT or
render captions into the video. In **Memes**, choose Solo or Split and add
text to a still or clip — Face fit uses optional local tools. The **Carousel
builder** exports numbered slides and a caption file.

</details>

<details>
<summary><b>🗓️ Plan and compare posts</b></summary>

Use **Hook bank** to save openings, **Trial reels** to compare versions, and
**Schedule** to plan dates. Writing and planning tools keep their work in the
local workspace. Review any generated text before publishing.

</details>

## Your first 5 minutes

1. **Install** the Setup.exe or Portable.zip above.
2. Press **Ctrl+K**, type `cut`, and open **Video Cut**.
3. Drop in a recording, mark a range with **I** / **O**, press **X**.
4. Export an MP4 — that's your first edit done. 🎉
5. Next, try **Reverse Engineer** on a video you admire and see how it's built.

## Privacy

Your footage, projects, transcripts, and planning notes stay in your local
workspace. Media processing runs locally with FFmpeg and FFprobe. Optional
tools are downloaded during setup only when you choose them. Never share a
working copy that contains a Workspace folder, personal footage, keys, or
saved projects.

## Build from source

Hey Nerd Edits is built with **React, TypeScript, Tauri, and Rust**.
See [docs/development.md](docs/development.md) for setup and build steps.

## Docs

- [Installation and troubleshooting](docs/installation.md)
- [Editing and creator guide](docs/guide.md)
- [Build from source](docs/development.md)
- [Third-party software and licenses](docs/third-party.md)

## FAQ

<details>
<summary><b>Windows says "Windows protected your PC" — is it safe?</b></summary>

That is SmartScreen warning about an unsigned preview build. Download only
from this repository's Releases page, verify the file against
`SHA256SUMS.txt`, then choose **More info → Run anyway** if the hash matches.

</details>

<details>
<summary><b>Does my footage get uploaded anywhere?</b></summary>

No. Editing and analysis run locally. AI provider features (Gemini,
Antigravity, Ollama) only send what you confirm, and your API key is kept in
memory for the session — never saved to disk. See [SECURITY.md](SECURITY.md).

</details>

<details>
<summary><b>Installer or Portable — which one?</b></summary>

Installer for everyday use on your own PC. Portable if you want it on a USB
drive or can't install software. Both are the same app and version.

</details>

<details>
<summary><b>Why does first setup download ~114 MB?</b></summary>

That is FFmpeg/FFprobe, the local video engine, if your PC doesn't already
have compatible tools. After setup, editing works offline.

</details>

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
Use the issue templates, include your Windows and app versions, and please
don't attach personal footage or keys. Security problems go through
[SECURITY.md](SECURITY.md), never a public issue.

## License

The application source is available under the [MIT license](LICENSE).
Dependencies and optional downloads retain their own licenses — see
[third-party software and licenses](docs/third-party.md).

---

<div align="center">

**Hey Nerd Edits** — made for creators who'd rather edit than upload. 🎬

</div>
