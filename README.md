# Pause — "A calm voice before you pay."

Pause is a zero-cost, voice-first Android scam guardian designed for 55+ and first-time smartphone users in India. Users put an unknown call on speakerphone; Pause listens in Hindi, English, and Hinglish, speaks calm warnings out loud when a caller uses scam tactics, and can alert a trusted family member.

---

## Architecture (Zero-Cost Stack)

| Layer | Technology | Cost |
| --- | --- | --- |
| Mobile App | Expo SDK 58 (`com.pause.guardian`), React Native, TypeScript | Free |
| Speech to Text | `expo-speech-recognition` (`hi-IN`, `en-IN`, continuous + interim) + optional Sarvam Saaras v4 | Free (Sarvam optional credits) |
| Text to Speech | `expo-speech` (`hi-IN` / `en-IN`, calm `rate: 0.9`) | Free |
| Rule + Fuzzy Engine | Local deterministic rule engine + `fuse.js` command matching | Free & offline |
| LLM Analysis Proxy | Google Gemini (`gemini-2.5-flash`) via Cloudflare Worker | Free tier |
| Local Storage | `react-native-mmkv` (24-hour transcript auto-purge, zero audio saved) | Free |
| Family Alerts | Firebase Cloud Messaging (Spark Plan) via Worker HTTP v1 + WhatsApp/SMS fallback | Free |
| Background Listening | Custom Kotlin Android Foreground Service (`foregroundServiceType="microphone"`) | Free |

---

## Repository Structure

- `App.tsx`, `index.ts`, `app.json`, `app.config.ts`, `eas.json` — Expo SDK 58 app entrypoint, permissions, share-intent & conditional Firebase configuration, and EAS build profiles.
- `src/constants/app.ts` — Single constants file holding app name (`Pause`), tagline, helpline (`1930`), and wake-word variants (`Pause`, `Paus`, `Pauz`, `Pose`, `पॉज़`, `पॉज`).
- `src/engine/riskEngine.ts` — Instant rule scorer + `max(ruleScore, llmRisk)` + false-alarm suppression + SMS evaluator.
- `src/engine/voiceCommands.ts` — Start-of-phrase wake-word detector and `fuse.js` fuzzy command matcher.
- `src/context/PauseContext.tsx` — Voice dialog flow, 10s/30s LLM loop, 8s silence escalation, 10s noise freeze, mic-blocked dual-phone warning, and call-state hooks.
- `src/screens/` — `HomeScreen.tsx`, `LiveCallScreen.tsx`, `AfterCallScreen.tsx`, `FamilyModeScreen.tsx`, `ReportScreen.tsx`, `SmsCheckScreen.tsx`, `SettingsScreen.tsx`, and Step 1 `CallMicTestScreen.tsx`.
- `modules/pause-call-state/` — Local Expo Kotlin native module providing `READ_PHONE_STATE` call detection, `AudioManager` speakerphone inspection, and `PauseForegroundService` (`microphone` foreground service + local alert notifications).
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
   - `app.config.ts` automatically detects `google-services.json` and enables `@react-native-firebase/app` + `@react-native-firebase/messaging` during prebuild/EAS build.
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
npx tsc --noEmit
node --experimental-strip-types --test tests/pause.test.ts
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

### 5. Running on a Real Android Phone

1. Enable **Install unknown apps** for your browser/file manager on the phone.
2. Download and install the APK from the `eas build -p android --profile preview` link.
3. Open **Pause**, tap **Settings → Step 1: Speakerphone Call-Mic Test**, and test during a real speakerphone call:
   - Some Android handsets block third-party microphone capture during cellular calls (`AudioRecord` stays flat).
   - If blocked, Pause speaks: *"Main is phone par call nahi sun pa raha. Doosre phone par Pause chalaiye aur speaker ke paas rakhiye."*
4. For single-phone demos anytime, tap **Simulate scam call** on Home to run all 4 scripts from `demo-calls.json` through caller TTS.

---

### 6. Optional Sarvam Saaras STT Upgrade

In **Settings**, enable **Use Sarvam Saaras STT** and paste an API key from [Sarvam AI](https://www.sarvam.ai/) (free signup credits). Leave off to use free Android on-device/system `SpeechRecognizer`.
