# Smart Electric Studio

Smart Electric Studio is a desktop IoT engineering workspace for ESP8266/ESP32 projects. Its Tauri desktop app stores projects locally and can use optional local tools for USB/firmware workflows.

## Download and install

Open the repository's [Releases](https://github.com/kaium4547/smart-electric-iot-builder/releases) page and download the installer for your computer:

- **Windows:** `.exe` or `.msi`
- **macOS:** `.dmg`
- **Linux:** `.AppImage` or `.deb`

Install or open the downloaded file and launch **Smart Electric Studio**. Builds are not code-signed, so Windows or macOS may show a security warning the first time.

## Build or run from source

Install Node.js 22 or newer and the Tauri v2 prerequisites for your operating system. Then run:

```sh
npm ci
npm run desktop:dev
```

To build an installer locally:

```sh
npm run desktop:build
```

Installers are generated under `src-tauri/target/release/bundle/`. The **Build desktop installers** GitHub Actions workflow also builds Windows, macOS, and Linux installers; pushing a `v*` tag publishes them as a GitHub Release.

See [`src-tauri/TAURI_DESKTOP_SETUP.md`](src-tauri/TAURI_DESKTOP_SETUP.md) for platform prerequisites and more details.
