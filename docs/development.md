# Build from source

Use Windows x64 with Node.js, npm, Rust and the Microsoft C++ build tools required by Tauri. Install the Microsoft Edge WebView2 Runtime for the desktop app. FFmpeg and FFprobe are needed for media operations.

From the repository root, run

```powershell
npm ci
npm test
npm run build
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo build --release --locked --manifest-path src-tauri/Cargo.toml
```

The release executable is under `src-tauri/target/release/`. For frontend development, `npm run dev` starts the Vite server. The desktop application embeds the production frontend built by `npm run build`.

The `distribution/` directory contains the Windows installer source, optional tool setup and notice generation. The original workspace packaging process uses its own build environment and sample media. Release binaries are distributed through GitHub Releases.

Some integration tests require Windows desktop interaction or additional local media tools. Review their inputs before running them. Keep private footage outside the repository.
