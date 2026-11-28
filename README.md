# Pause — "A calm voice before you pay."

Pause is a zero-cost Android scam guardian built for India. It protects users during unknown calls and suspicious SMS messages in Hindi, English, and Hinglish using the exact same detection engine, privacy rules, and demo calls across two UI modes:

- **Simple Mode:** Voice-first, huge text, one big mic button, everything spoken aloud. Designed for elderly and low-literacy users.
- **Standard Mode:** Quiet Material 3 experience (adaptive Light & Dark system themes), bottom tabs (`Home`, `History`, `Check SMS`, `Settings`), heads-up notifications with action buttons, live ongoing risk notification, and tap-first workflows.

On first launch, Pause asks the user to choose between **Simple** and **Standard** (and speaks the choice aloud in Hindi). A family member can switch modes anytime in Settings or lock **Simple Mode** with a **4-digit PIN**.

---

## Screenshots (Simple Mode & Standard Mode)

### First-Launch Mode Selection & Simple Mode

| Mode Selection (Spoken in Hindi) | Simple Mode — Home | Simple Mode — Live Scam Call |
| :---: | :---: | :---: |
| ![Mode Selection](docs/screenshots/mode-selection.png) | ![Simple Home](docs/screenshots/simple-home.png) | ![Simple Live Call](docs/screenshots/simple-live-call.png) |

### Standard Mode (Material 3 Light & Dark Themes)

| Home (Light) | Live Call (Light) | History — Last 24h (Light) |
| :---: | :---: | :---: |
| ![Standard Home](docs/screenshots/standard-home-light.png) | ![Standard Live Call](docs/screenshots/standard-live-call-light.png) | ![Standard History](docs/screenshots/standard-history-light.png) |

| Call Summary (Dark) | Check SMS (Light) | Settings & Parent PIN Lock (Dark) |
| :---: | :---: | :---: |
| ![Standard Summary](docs/screenshots/standard-summary-dark.png) | ![Standard SMS Check](docs/screenshots/standard-sms-light.png) | ![Standard Settings](docs/screenshots/standard-settings-dark.png) |

---

## Key Features Across Both Modes

- **Shared Detection Engine (`src/engine/riskEngine.ts`):** Instant local rule scoring (OTP, UPI PIN, AnyDesk/screen share, CBI/digital arrest, extreme urgency, secrecy — plus one-sided earpiece user-speech rules when speakerphone is off) combined via `max(ruleScore, llmRisk)` with optional Cloudflare Worker Gemini analysis every 10s over the last 30s of speech.
- **One-Sided Earpiece/Headset Mode:** When a call is on earpiece or headset (`onRouteChange` every 2s), Pause monitors the user's side (`"Hearing only you. Turn on speaker for full protection."`), warns with a strong long-short-long cheek vibration, notification, and `"Speaker on kijiye"`, alerts family immediately if OTP/PIN digits are read aloud, and switches automatically to full mode (`"Ab main sun raha hoon."`) when speakerphone turns on.
- **4 Built-in Demo Calls (`demo-calls.json`):** The exact same 4 demo calls (Fake Bank KYC, Digital Arrest, Normal Delivery, Normal Family) run in both Simple and Standard modes.
- **Standard Mode Alerts & Native Android Integration:**
  - **Risk 40–69:** Heads-up notification (`"Careful: this caller may be a scammer. Don't share OTP or PIN."`) with optional vibration.
  - **Risk 70+:** Urgent heads-up notification with strong vibration pattern and quick action buttons (`Hang up guide`, `It's safe`, `Report`).
  - **Ongoing Foreground Notification:** Live risk level (`0–100`) updates in-place while listening so you can glance without opening the app.
  - **Optional Floating Risk Bubble (`SYSTEM_ALERT_WINDOW`):** Explains why before requesting permission; Pause works fully without it.
- **Interaction & Privacy Guarantees:**
  - Zero call audio is ever saved; call transcripts auto-delete after 24 hours.
  - Family alerts share only metadata (`riskScore`, `scamType`, `timestamp`) — never transcripts.
  - Standard Mode uses tap-first confirm dialogs (`Report`, `Send family alert`, `Delete all now`), keeps silence escalation (`85+` after 8s) and voice warnings **off by default**, and offers **"Add to safe numbers"** when tapping **"It's safe"** (which lowers risk by 30).

---

## Architecture (Zero-Cost Stack)

| Layer | Technology | Cost |
| --- | --- | --- |
| Mobile App | Expo SDK 58 (`com.pause.guardian`), React Native, TypeScript | Free |
| Call Audio Capture (Android 10+) | Custom Kotlin `PauseAccessibilityService` (`AudioRecord` `VOICE_RECOGNITION` fallback `MIC`, 16 kHz mono PCM WAV chunks) + small top `TYPE_ACCESSIBILITY_OVERLAY` indicator | Free |
| Speech to Text | Real calls: Cloudflare Worker `/stt` (Sarvam `saaras:v4`, `codemix`) online + **Vosk** (`vosk-model-small-hi-0.22` & `vosk-model-small-en-in-0.4`) offline fallback; Outside calls: `expo-speech-recognition` | Free (Sarvam optional credits) |
| Unknown Call Screening | Android `PauseCallScreeningService` (`ROLE_CALL_SCREENING` + `ContactsContract.PhoneLookup`) speaks `"Anjaan number. Speaker par daal ke Pause chalu kijiye."` | Free |
| Text to Speech | `expo-speech` & native Android `TextToSpeech` (`hi-IN` / `en-IN`, calm `rate: 0.9`) | Free |
| Rule + Fuzzy Engine | Local deterministic rule engine + `fuse.js` command matching | Free & offline |
| LLM Analysis Proxy | Google Gemini (`gemini-3.5-flash-lite` + `gemini-3.8-flash` fallback) via Cloudflare Worker | Free tier |
| Local Storage | `react-native-mmkv` (24-hour transcript auto-purge, zero audio saved) | Free |
| Family Alerts | Firebase Cloud Messaging (Spark Plan) via Worker HTTP v1 + WhatsApp/SMS fallback | Free |
| Background Listening & Overlays | Custom Kotlin Android Foreground Service (`foregroundServiceType="microphone"`), heads-up action notifications & optional overlay bubble | Free |

---

## Distribution Policy Note (Sideloading APK vs. Google Play)

> **Important:** **This build is for sideloading (APK).**  
> Starting with Android 10, ordinary third-party apps receive silence from the microphone during an active cellular call (`MODE_IN_CALL`), and Google's on-device `SpeechRecognizer` runs in a separate Google app so it also receives silence during calls. Pause uses `PauseAccessibilityService` with `AudioRecord` + a top accessibility indicator overlay to capture speakerphone call audio and monitor locally without saving any audio.  
> **Google Play does not allow Accessibility Services to be used for capturing call audio**, so an eventual Google Play release would require a different distribution path — such as an **OEM preinstall/allowlist agreement** or **telecom/carrier partnership**.

---

## Tested Devices Compatibility Matrix

Use `Settings → Speakerphone call-mic test` (or place a real call with Accessibility enabled) to verify hardware behavior on each handset. Android OEMs vary in how strictly their audio HAL restricts call audio capture:

| Brand | Model / SoC | Android Version | Accessibility Call Audio Status | Notes |
| :--- | :--- | :--- | :--- | :--- |
| Google | Pixel *(untested — pending device check)* | Android 13 / 14 / 15 | **Pending test** | Standard AOSP `VOICE_RECOGNITION` Accessibility behavior; Android 13+ requires **Allow restricted settings** after APK sideload |
| Samsung | Galaxy M / A / S series *(untested — pending device check)* | Android 12 / 13 / 14 (One UI) | **Pending test** | Verify `Installed apps > Pause > On`; some carriers silence upstream voice HAL regardless of Accessibility |
| Xiaomi / Redmi / POCO | HyperOS / MIUI *(untested — pending device check)* | Android 12 / 13 / 14 | **Pending test** | Enable Accessibility (`Downloaded apps > Pause`) and lock Pause in Recents / disable MIUI battery saver |
| OnePlus / OPPO / Realme | ColorOS / OxygenOS *(untested — pending device check)* | Android 13 / 14 | **Pending test** | May require **Allow restricted settings** in App Info `⋮` menu before enabling Accessibility |

*(If audio levels stay flat for 8 seconds even with Accessibility enabled, Pause automatically detects the hardware restriction and prompts the dual-phone speakerphone setup.)*

---

## Repository Structure

- `App.tsx`, `index.ts`, `app.json`, `app.config.js`, `eas.json` — Expo SDK 58 entrypoint, mode router, permissions, share-intent & conditional Firebase configuration, and EAS build profiles.
- `src/constants/app.ts` — Single constants file holding app name (`Pause`), tagline, helpline (`1930`), and wake-word variants (`Pause`, `Paus`, `Pauz`, `Pose`, `पॉज़`, `पॉज`).
- `src/engine/riskEngine.ts` — Instant rule scorer + `max(ruleScore, llmRisk)` + false-alarm suppression + SMS evaluator.
- `src/engine/voiceCommands.ts` — Start-of-phrase wake-word detector and `fuse.js` fuzzy command matcher.
- `src/engine/modeHelpers.ts` — Mode selection defaults, 4-digit parent PIN lock hashing/verification, weekly call stats, 24h history filter, and safe/blocked number matching.
- `src/context/PauseContext.tsx` & `src/hooks/usePause.ts` — Shared state, detection loop, notifications, overlays, family alerts, and call-state hooks used by both UI modes.
- `src/ui/shared/` — `ModeSelectionScreen.tsx` and `PinLockModal.tsx`.
- `src/ui/simple/` — Simple Mode UI (`SimpleRouter.tsx`, `HomeScreen.tsx`, `LiveCallScreen.tsx`, `AfterCallScreen.tsx`, `FamilyModeScreen.tsx`, `ReportScreen.tsx`, `SmsCheckScreen.tsx`, `SettingsScreen.tsx`).
- `src/ui/standard/` — Standard Mode Material 3 UI (`theme.ts`, `StandardRouter.tsx`, `HomeScreen.tsx`, `LiveCallScreen.tsx`, `HistoryScreen.tsx`, `CallSummaryScreen.tsx`, `SmsCheckScreen.tsx`, `SettingsScreen.tsx`, `ReportScreen.tsx`, `FamilyModeScreen.tsx`, and components).
- `src/screens/CallMicTestScreen.tsx` — Step 1 speakerphone call-mic hardware diagnostic.
- `modules/pause-call-state/` — Local Expo Kotlin native module providing `READ_PHONE_STATE` call detection, `AudioManager` speakerphone inspection, `PauseForegroundService` live risk notification updates, heads-up scam notifications with action buttons, optional floating dialer risk bubble, and native contact picker.
- `cloudflare-worker/` — Cloudflare Worker proxy for Gemini, 6-digit family pairing KV store, and FCM HTTP v1 push notifications.
- `demo-calls.json` — The 4 scripted demo calls (2 scams, 2 normal calls).

---

## Setup Guide

### 1. Deploy the Cloudflare Worker & Gemini Free Tier Key

1. Get a free Gemini API key from [Google AI Studio](https://aistudio.google.com/).
2. Install dependencies inside `cloudflare-worker/`:
   ```bash
   cd cloudflare-worker
   npm install
   npx wrangler login
   ```
3. Create a free Workers KV namespace and copy its ID into `cloudflare-worker/wrangler.toml` (`REPLACE_WITH_YOUR_KV_NAMESPACE_ID`):
   ```bash
   npx wrangler kv namespace create PAUSE_KV
   ```
4. Upload your Gemini key as a Worker secret (never ship it inside the Android app):
   ```bash
   npx wrangler secret put GEMINI_API_KEY
   ```
5. Deploy the Worker:
   ```bash
   npx wrangler deploy
   ```
6. Open **Settings** inside Pause and paste your `https://<worker>.workers.dev` URL. (Leave it blank to run 100% offline rule-based detection.)

---

### 2. Firebase Spark Project (Free Family Push Alerts)

1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a project on the free **Spark plan**.
2. Add an Android app with package name **`com.pause.guardian`**.
3. Download **`google-services.json`** and place it in the root directory (`./google-services.json`).
   - `app.config.js` automatically detects `google-services.json` and enables `@react-native-firebase/app` + `@react-native-firebase/messaging` during prebuild/EAS build.
   - Without `google-services.json`, the app still builds cleanly and uses the Worker alert feed + offline WhatsApp/SMS prefilled composer fallback.
4. For FCM push delivery from the Worker:
   - In Firebase Console → **Project Settings → Service accounts**, click **Generate new private key** (JSON).
   - Upload that JSON to Cloudflare Worker:
     ```bash
     cd cloudflare-worker
     npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
     ```

---

### 3. Install App Dependencies & Run Verification Tests

```bash
npm install
npm run typecheck
npm test
```

---

### 4. Building with EAS (Development, Standalone Preview APK, Production AAB)

`eas.json` defines three profiles:

- **Standalone Installable APK (works offline without Metro dev server):**
  ```bash
  npx eas build -p android --profile preview
  ```
- **Expo Dev Client APK (for live Metro debugging):**
  ```bash
  npx eas build -p android --profile development
  npx expo start --dev-client
  ```
- **Google Play Store AAB:**
  ```bash
  npx eas build -p android --profile production
  ```

---

### 5. Running on a Real Android Phone (Sideloaded APK Setup)

1. Enable **Install unknown apps** for your browser/file manager and install the APK from `eas build -p android --profile preview` (or `development`).
2. Choose **Simple** or **Standard** mode on first launch (switchable anytime in **Settings**, with optional 4-digit PIN lock for Simple mode).
3. **Enable Call Audio Accessibility (Required on Android 10+):**
   - Open Pause → tap the **Enable Accessibility** banner on Home (or **Settings → Set up call audio Accessibility**).
   - **Android 13+ sideload step:** If `Pause` is greyed out in Accessibility, tap **Open App Info** → top-right **`⋮`** menu → **Allow restricted settings**.
   - Then open **Accessibility Settings** → **Installed apps** → **Pause** → **On** (description: *"Pause listens to speakerphone calls to warn you about scams. No audio is stored."*).
4. **Optional Unknown Caller Screening (`CallScreeningService`):**
   - Grant Caller ID / Call Screening (`ROLE_CALL_SCREENING`) in Onboarding or **Settings**.
   - Whenever an unknown number not in your Contacts rings, Pause shows a notification and speaks *"Anjaan number. Speaker par daal ke Pause chalu kijiye."* even without mic access.
5. Open **Settings → Speakerphone call-mic test** to test during a real speakerphone call:
   - If your handset still feeds silenced audio for **8 seconds** during an active call, Pause automatically displays the dual-phone speakerphone guidance.
6. For offline real-call transcription, Pause bundles **Vosk** (`vosk-model-small-hi-0.22` + `vosk-model-small-en-in-0.4`) via `modules/pause-audio/android/build.gradle` as an automatic fallback when Worker `/stt` is offline or unavailable. For single-phone scripted demos anytime, tap **Try a demo call** on Home (`demo-calls.json`).

---

### 6. Optional Sarvam Saaras STT Upgrade

1. Upload your Sarvam subscription key from [Sarvam AI](https://www.sarvam.ai/) as a Cloudflare Worker secret (never shipped in the app):
   ```bash
   cd cloudflare-worker
   npx wrangler secret put SARVAM_API_KEY
   ```
2. In **Settings**, turn on **Better accent recognition (Sarvam)** (off by default).
3. During calls, Pause records transient 5-second 16 kHz mono chunks via `expo-audio`, posts them to `POST /stt` (`saaras:v4`, `codemix`, scam keyterms), deletes each file immediately after upload, and automatically falls back to on-device STT for the rest of the call if `/stt` times out (>4s), hits 429, or errors.
