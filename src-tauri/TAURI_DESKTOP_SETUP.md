# Smart Electric Studio desktop setup

The desktop app uses Tauri v2 to package the existing React + Vite interface. Projects are stored in the user's application data directory, and serial-port access is provided by the Rust desktop shell.

## Download a built installer

Use the repository's [Releases page](https://github.com/kaium4547/smart-electric-iot-builder/releases) to download the installer for Windows (`.exe` or `.msi`), macOS (`.dmg`), or Linux (`.AppImage` or `.deb`). The GitHub Actions workflow builds all three platforms when run manually and publishes installers when a `v*` tag is pushed.

Installers are not code-signed; the operating system may show a first-run security warning.

## Prerequisites to build locally

- Node.js 22 or newer
- Rust stable toolchain
- **Windows:** Microsoft C++ Build Tools and the WebView2 Runtime
- **macOS:** Xcode Command Line Tools
- **Linux:** GTK/WebKitGTK and Tauri's native build dependencies (see the [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/))

## Run and build

```sh
npm ci
npm run desktop:dev
npm run desktop:build
```

Installers are written to `src-tauri/target/release/bundle/`.

Optional tools such as PlatformIO or esptool are detected from the system `PATH`; they are not bundled with the app.
