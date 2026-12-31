# Smart Electric IoT Builder — Firebase Setup (No Billing / Spark Tier)

## 1. Active Services (Auth + Cloud Firestore Only)
This application uses **only**:
- **Firebase Authentication** (Google Sign-In works immediately; Email/Password requires enabling in Firebase Console).
- **Cloud Firestore** (stores users, homes, rooms, devices, configurations, build queue records, firmware metadata, schedules, scenes, commands, and admin audit logs).

**Firebase Storage and Cloud Functions are NOT initialized or required.** No Blaze billing upgrade or Google Cloud $300 Free Trial is needed.

## 2. Enable Email/Password Sign-In (Optional)
1. Open the [Firebase Console](https://console.firebase.google.com/).
2. Select your project → **Authentication** → **Sign-in method**.
3. Enable **Email/Password** and click **Save**.
4. Confirm your app domains are listed under **Authorized domains**.

## 3. Firmware Binaries (.bin) — External Storage Design
Compiled ESP32 binaries are **never** uploaded to Firestore or Firebase Storage.
Instead, configure an external provider later (implemented via `src/lib/artifactProvider.ts`):
- **GitHub Releases / GitHub Actions Artifacts** (free for public/private quotas)
- **Cloudflare R2** (S3-compatible)
- **AWS S3 / Backblaze B2 / MinIO**
- **Self-hosted HTTPS artifact server**

Store only the HTTPS download URL, provider name, version, and SHA-256 checksum inside Firestore `firmware_library`.

## 4. Automated ESP32 Firmware Compilation (GitHub Actions)
1. Copy `firmware/github-actions/platformio-build.yml` into `.github/workflows/platformio-build.yml`.
2. Export your generated configuration bundle (`.zip`) from **Firmware Builder**.
3. Pass the bundle URL (HTTPS) to the GitHub Actions workflow (`build_id`, `board_env`, `config_bundle_url`).
4. Download the compiled `firmware.bin` from GitHub Actions artifacts and verify its SHA-256 digest in **Security Center**.

## 5. Android APK Build (Capacitor)
```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "Smart Electric Home" "com.smartelectric.home" --web-dir=dist
npm run build
npx cap add android
npx cap sync android
npx cap open android
```
