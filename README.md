# Hey Nerd Edits

A Windows video editor and creator workspace for cutting footage, studying reference edits, making memes and planning short videos. Built with React, TypeScript, Tauri and Rust. Media processing runs locally with FFmpeg and FFprobe.

**Current preview: 0.5.2 · Windows x64**

## Start here

1. Open the repository’s **Releases** tab and download the latest **Setup.exe** or **Portable.zip**.
2. For the installer, open Setup.exe and follow the tool setup prompts. For the portable version, extract the entire ZIP, run **SetupTools.exe**, then open **Hey Nerd Edits.exe**.
3. Open **Settings** and check Tools & storage. Optional speech and vision tools may need an internet connection during setup.
4. Choose **New idea** or select a tool in the sidebar. Press **Ctrl+K** to search tools.

Windows builds are unsigned. Check the included SHA256SUMS.txt against your download. See [installation](docs/installation.md) for setup and troubleshooting.

## Explore the tools

<details>
<summary>Cut a video</summary>

Open Video Cut and choose a recording. Drag across the waveform or use I and O to mark a range. Press X to cut or P to protect it. Use Ctrl+Z to undo. Auto Trim finds pauses you can review before applying. Save a project to keep the edit adjustable, or export an MP4 to share.
</details>

<details>
<summary>Remove a visible detail or a spoken phrase</summary>

Open Magic Eraser and draw a picture region. Blend works for small areas. Solid cover is better for hiding private details. Set the time range and review every affected frame. For movement, add positions at different times and check the path. In Speech, select a time range or words from a local transcript, then cut the corresponding picture and sound.
</details>

<details>
<summary>Study a reference with Reverse Engineer</summary>

Choose a scan mode before selecting your video. Quick estimates cuts at 6 fps. Precise cuts measures timing at 30 fps. Detailed also checks local vision samples and needs optional tools. Save a style to reuse its colours and framing, or export the shot list. Short shots can be missed in Quick mode.
</details>

<details>
<summary>Make captions, memes and slides</summary>

Use Captions to edit timed text or transcribe locally. Export SRT or render captions into the video. In Memes, choose Solo or Split and add text to a still or clip. Face fit uses optional local tools. Carousel builder exports numbered slides and a caption file.
</details>

<details>
<summary>Plan and compare posts</summary>

Use Hook bank to save openings, Trial reels to compare versions, and Schedule to plan dates. The writing and planning tools keep their work in the local workspace. Review any generated text before publishing.
</details>

## Learn more

- [Installation and troubleshooting](docs/installation.md)
- [Editing and creator guide](docs/guide.md)
- [Build from source](docs/development.md)
- [Third-party software and licenses](docs/third-party.md)

The application source is available under the MIT license. Dependencies and optional downloads retain their own licenses. Review edits, transcripts and masks before sharing a finished video.
