# Environment Variables & Secrets Guide — Smart Electric IoT Builder

## 1. Normal Startup Rules
- **No optional integration is required** to run Hardware Configurator, MCU/Board Registry, Pin Manager, Firmware Builder, or local development.
- **Never prefix private secrets with `VITE_`** — any `VITE_*` variable is bundled publicly into browser JavaScript.
- Do **not** enter fake/placeholder values into live environment secrets.

---

## 2. Public Client Variables (`VITE_` — Optional Overrides)
These contain non-sensitive public configuration only. By default, the app loads them from the provisioned `firebase-applet-config.json`.

| Variable | Required | Where to Find |
| --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | Optional override | Firebase Console → Project Settings → Your Apps → Web App |
| `VITE_FIREBASE_AUTH_DOMAIN` | Optional override | Same Web App config (`<project>.firebaseapp.com`) |
| `VITE_FIREBASE_PROJECT_ID` | Optional override | Same Web App config |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Optional override | Same Web App config |
| `VITE_FIREBASE_APP_ID` | Optional override | Same Web App config |
| `VITE_FIREBASE_FIRESTORE_DATABASE_ID` | Optional override | Firebase Console → Firestore Database ID |
| `VITE_EXTERNAL_ARTIFACT_BASE_URL` | Optional | Public HTTPS base URL for compiled `.bin` files (GitHub Releases, Cloudflare R2, S3, or custom HTTPS server) |

---

## 3. Private Server-Side Variables (Never in Frontend)
Keep these exclusively on your backend server, GitHub Actions repository secrets, or isolated CI worker.

| Variable | Integration | Where to Obtain |
| --- | --- | --- |
| `MQTT_BROKER_URL` | MQTT over TLS | HiveMQ Cloud, EMQX Cloud, or self-hosted Mosquitto (`mqtts://host:8883`) |
| `MQTT_USERNAME` | MQTT over TLS | Broker dashboard → Access Management / Credentials |
| `MQTT_PASSWORD` | MQTT over TLS | Broker dashboard → generate dedicated least-privilege password |
| `BUILD_WORKER_WEBHOOK_URL` | External CI Build Worker | Your GitHub Actions dispatch endpoint or private PlatformIO worker URL |
| `BUILD_WORKER_SIGNING_SECRET` | External CI Build Worker | Generate locally with `openssl rand -hex 32` |
| `GEMINI_API_KEY` | Optional future server AI | Managed by AI Studio Secrets panel (not required by current app startup) |
