# Pause — *"A calm voice before you pay."*

**Pause** is a real-time phone call & SMS scam guardian for India in Hindi, Hinglish, and Indian English — featuring **Simple Mode** (voice-first, large typography for elderly users) and **Standard Mode** (Material 3 tabbed UI), powered offline by deterministic scam rules with optional Gemini AI & Sarvam speech recognition.

| Simple Mode — Home | Simple Mode — Live Scam Call | Standard Mode — Live Call |
| :---: | :---: | :---: |
| ![Simple Home](docs/screenshots/simple-home.png) | ![Simple Live Call](docs/screenshots/simple-live-call.png) | ![Standard Live Call](docs/screenshots/standard-live-call-light.png) |

---

## Quick Start (For Judges — No API Keys Required)

Pause builds cleanly into a self-contained web bundle and Express server with **zero `.env` files and zero API keys required**:

```bash
git clone https://github.com/tavishchaudhary007/pause.git
cd pause
docker compose up
```

Then open **`http://localhost:3000`** in your browser.

### Try This (Live Mic, Web Push Family Alerts & Demo Calls)

1. **Live Mic Voice Protection:** Pick **Simple** or **Standard** mode → click **Live test: speak like a scammer** (`"Pause listens only while this screen is open. No audio is stored."`). Read the suggested scam lines aloud (or type them if SpeechRecognition isn't supported):
   - `"Aapka KYC expire ho gaya hai, OTP batayiye"`
   - `"This is CBI, you are under digital arrest, don't tell anyone"`
   - `"AnyDesk install kijiye, abhi turant"`
   - Safe line: `"Aapka parcel aa gaya hai, ghar par hain?"`
   Say or tap **Kaat do** to end the session, trigger a family alert, and review the **After call summary**.
2. **Real Web Push Family Alerts (`/family`):** Open **`http://localhost:3000/family`** in a second browser tab or phone, enter the 6-digit pairing code shown on Pause, and tap **Get alerts** (VAPID Web Push + Service Worker `sw.js` + live stream, with a **Send on WhatsApp** fallback button on every alert card).
3. **Browser-to-Browser WebRTC Call (`/call`):** Open **`http://localhost:3000/call`**, click **Create room**, open the caller link in a second tab as **Join as caller**, and test real-time P2P audio protection + **Kaat do** remote hangup (`stun.l.google.com:19302` + WebSocket `/ws/call`).
4. **Scripted Demo Calls & SMS:** Click **Try a demo call** → **Fake bank KYC** to watch the risk meter hit red (`100/100`), test **Was it real?**, **Report to 1930**, and **Check SMS**.
5. Notice the calm banner `"AI check off: key not set. Using built-in scam rules."` confirming Pause works completely with zero cloud keys configured.

### Optional Cloud Keys (`.env.example`)

By default, `server/index.js` returns `{"error":"key_not_set"}` for `/api/analyze` and `/api/stt`, and generates an ephemeral VAPID keypair at startup for Web Push. To enable persistent VAPID keys, Gemini cross-checks, or Sarvam STT:

```bash
cp .env.example .env
# Edit .env with your own keys:
# GEMINI_API_KEY=your_key_here
# GEMINI_MODEL=gemini-2.5-flash
# SARVAM_API_KEY=your_key_here
# VAPID_PUBLIC_KEY=your_vapid_public_key_here
# VAPID_PRIVATE_KEY=your_vapid_private_key_here
docker compose up --build
```

---

## Android Build vs. Web Demo

> **Important Note on Browsers vs. Cellular Calls:**  
> **Web cannot monitor or end normal SIM cellular calls** — that requires the native **Android APK** (`PauseAccessibilityService` listening on speakerphone). The Web app runs the **exact same detection brain** across live microphone speech (**Live test: speak like a scammer**), scripted demos, and browser-to-browser **WebRTC calls** (`/call`), plus **Web Push family alerts** (`/family`).

| Capability | Web Demo (`localhost:3000`) | Android Native APK |
| :--- | :--- | :--- |
| Live Microphone Scam Protection | `Sarvam /api/stt` (5s `MediaRecorder` if key set) → Web Speech API (`hi-IN`/`en-IN`) → typed fallback | `PauseAccessibilityService` (`AudioRecord`) + `expo-speech-recognition` |
| Scripted Demo Calls (All 4) | Full (Web SpeechSynthesis) | Full (`expo-speech` + speakerphone) |
| Browser Peer-to-Peer Call Room | **`/call`** WebRTC + `/ws/call` WebSocket STUN | Native telecom dialer / speakerphone |
| Scam Rule Engine & Risk Meter | Full (in browser) | Full (local JS + Hermes) |
| **Live Cellular SIM Call Capture (Android 10+)** | Cannot capture normal SIM calls (browser sandbox) | Custom Kotlin **`PauseAccessibilityService`** (`VOICE_RECOGNITION` fallback `MIC`, 16 kHz WAV chunks + top indicator) |
| **One-Sided Earpiece Protection** | Full simulation / mic test | `AudioManager` 2s route monitor (`speaker` / `earpiece` / `headset`), cheek vibration, ongoing notification |
| **Unknown Caller Screening (`CallScreeningService`)** | Not available in browser | Custom **`PauseCallScreeningService`** (`ROLE_CALL_SCREENING` + Contacts lookup) speaks *"Anjaan number. Speaker par daal ke Pause chalu kijiye."* |
| **Family Push Alerts** | **`/family`** VAPID Web Push (`sw.js`) + live SSE stream + **Send on WhatsApp** | Firebase Cloud Messaging (HTTP v1 via `worker/`) + offline WhatsApp/SMS fallback |
| **Share-to-Pause SMS Check & Floating Bubble** | Paste SMS in browser | Android Share Intent from Messages/WhatsApp + optional `SYSTEM_ALERT_WINDOW` risk bubble |

---

## Architecture & Privacy

| Layer | Design |
| :--- | :--- |
| **Rules Engine (`src/engine/riskEngine.ts`)** | Deterministic Hindi / Hinglish / English phrase detection (`OTP`, `UPI PIN`, `AnyDesk`, `TeamViewer`, `KYC`, `digital arrest`, `CBI`, extreme urgency, secrecy, plus one-sided user-speech rules when not on speakerphone). Never blocked by network outages. |
| **Optional LLM Cross-Check** | Only when a Gemini key is set: sends the last 30 seconds of conversation text (not redacted yet) every 10s to `POST /api/analyze` (Express `server/index.js` in Docker, or Cloudflare `worker/` for mobile) using Gemini; final score is `max(ruleScore, llmRisk)`. |
| **Speech-to-Text (STT) Options** | • **Web:** Browser Web Speech API (`hi-IN` / `en-IN`) + typed command fallback<br>• **Android Real Calls Online:** Sarvam AI `saaras:v4` (`codemix`, scam keyterms) via `/stt`<br>• **Android Real Calls Offline:** Bundled **Vosk** models (`vosk-model-small-hi-0.22` & `vosk-model-small-en-in-0.4`) on-device<br>• **Android Outside Calls:** `expo-speech-recognition` |
| **Privacy** | Pause keeps no call audio. Each temporary WAV chunk from a real Android call is deleted right after transcription (`deleteChunkFile`); a dev-only debug-audio toggle (off by default, debug builds only) keeps short clips that auto-delete. Text transcripts auto-delete after **24 hours**, and family alerts carry metadata only (`riskScore`, `scamType`, `timestamp`, never transcripts).<br>**What can leave the device:** call audio chunks to Sarvam (only with a Sarvam key), transcript text to Gemini (only with a Gemini key), and browser speech audio to the browser vendor's speech service when Web Speech is used. Text is not redacted yet. Local rules and Vosk run fully on-device. |

---

## Mode Details & Screenshots

- **Simple Mode:** Voice-first, huge text, one big mic button, everything spoken aloud. Designed for elderly and low-literacy users.
- **Standard Mode:** Quiet Material 3 experience (adaptive Light & Dark system themes), bottom tabs (`Home`, `History`, `Check SMS`, `Settings`), heads-up notifications with action buttons, live ongoing risk notification, and tap-first workflows.

### More Screenshots (Mode Selection, Simple Mode & Standard Mode)

| Mode Selection (Spoken in Hindi) | Standard Home (Light) | History — Last 24h (Light) |
| :---: | :---: | :---: |
| ![Mode Selection](docs/screenshots/mode-selection.png) | ![Standard Home](docs/screenshots/standard-home-light.png) | ![Standard History](docs/screenshots/standard-history-light.png) |

| Call Summary (Dark) | Check SMS (Light) | Settings & Parent PIN Lock (Dark) |
| :---: | :---: | :---: |
| ![Standard Summary](docs/screenshots/standard-summary-dark.png) | ![Standard SMS Check](docs/screenshots/standard-sms-light.png) | ![Standard Settings](docs/screenshots/standard-settings-dark.png) |

---

## Building the Android APK

### Distribution Policy Note (Sideloading APK vs. Google Play)

> **Important:** **The Android build is distributed for sideloading (APK).**  
> Starting with Android 10, ordinary third-party apps receive silence from the microphone during an active cellular call (`MODE_IN_CALL`), and Google's on-device `SpeechRecognizer` runs in a separate Google app so it also receives silence during calls. Pause uses `PauseAccessibilityService` with `AudioRecord` + a top accessibility indicator overlay to capture speakerphone call audio locally without saving any audio.  
> **Google Play does not allow Accessibility Services to be used for capturing call audio**, so an eventual Google Play release would require an **OEM preinstall/allowlist agreement** or **telecom/carrier partnership**.

### Tested Devices Compatibility Matrix

Use **Settings → Speakerphone call-mic test** to verify hardware behavior on each handset:

| Brand | Model / SoC | Android Version | Accessibility Call Audio Status | Notes |
| :--- | :--- | :--- | :--- | :--- |
| Google | Pixel *(untested — pending device check)* | Android 13 / 14 / 15 | **Pending test** | Standard AOSP `VOICE_RECOGNITION` Accessibility behavior; Android 13+ requires **Allow restricted settings** after APK sideload |
| Samsung | Galaxy M / A / S series *(untested — pending device check)* | Android 12 / 13 / 14 (One UI) | **Pending test** | Verify `Installed apps > Pause > On`; some carriers silence upstream voice HAL regardless of Accessibility |
| Xiaomi / Redmi / POCO | HyperOS / MIUI *(untested — pending device check)* | Android 12 / 13 / 14 | **Pending test** | Enable Accessibility (`Downloaded apps > Pause`) and lock Pause in Recents / disable MIUI battery saver |
| OnePlus / OPPO / Realme | ColorOS / OxygenOS *(untested — pending device check)* | Android 13 / 14 | **Pending test** | May require **Allow restricted settings** in App Info `⋮` menu before enabling Accessibility |

*(If audio levels stay flat for 8 seconds even with Accessibility enabled, Pause automatically detects the hardware restriction and prompts the dual-phone speakerphone setup.)*

### Steps to Build & Run Android APK + Cloudflare Worker

1. **Install dependencies & run verification suite:**
   ```bash
   npm install
   npm run typecheck
   npm test
   ```
2. **Build standalone Android APK with EAS:**
   ```bash
   npx eas build -p android --profile preview
   ```
   Or build a Dev Client APK / production AAB:
   ```bash
   npx eas build -p android --profile development
   npx eas build -p android --profile production
   ```
3. **Optional Cloudflare Worker (`/worker`) for Mobile Family Alerts & Cloud AI/STT:**
   - Replace `REPLACE_WITH_YOUR_KV_NAMESPACE_ID` in `worker/wrangler.toml` after running `npx wrangler kv namespace create PAUSE_KV`.
   - Set secrets via Wrangler (`GEMINI_API_KEY`, `SARVAM_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`).
   - Run `cd worker && npm install && npx wrangler deploy`, then paste your Worker URL into **Settings** inside the Pause app.
4. **Optional Firebase Push (`google-services.json`):**
   - Place `google-services.json` (Android package `com.pause.guardian`) in the project root before building with EAS. Without it, Pause builds cleanly and falls back to the local/Worker alert feed plus WhatsApp/SMS composer.

---

## Repository Structure

- `App.tsx`, `index.ts`, `app.json`, `app.config.js`, `eas.json` — Expo SDK 58 entrypoint (Android + Web), phone-frame layout, permissions, and EAS profiles.
- `server/` — Lightweight Node/Express server (`server/index.js`) serving `dist/` and exposing optional `POST /api/analyze`, `POST /api/stt`, and `GET /api/config`.
- `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `.env.example` — Zero-config Docker runner for judges.
- `worker/` — Cloudflare Worker proxy for Gemini, 6-digit family pairing KV store, Sarvam STT, and FCM HTTP v1 push notifications.
- `src/constants/app.ts` — Single constants file holding app identity, helpline (`1930`), and wake-word variants.
- `src/engine/` — `riskEngine.ts`, `voiceCommands.ts`, `modeHelpers.ts`, `navigationHistory.ts`.
- `src/context/PauseContext.tsx` & `src/services/` — Shared state, cross-platform Web/Native shims (`.native.ts` / `.web.ts` / `.ts`), Web Speech API support, and TTS/haptics adapters.
- `src/ui/` — Shared onboarding/PIN modals, **Simple Mode**, and **Standard Mode** screens.
- `modules/pause-audio/` & `modules/pause-call-state/` — Local Expo Kotlin native modules for Accessibility call capture, CallScreeningService, foreground notifications, and overlay bubbles (with `.web.ts` stubs for browser builds).
- `demo-calls.json` — The 4 scripted demo calls (Fake Bank KYC, Digital Arrest, Normal Delivery, Normal Family).
