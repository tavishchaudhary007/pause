<p align="center"><img src="assets/icon.png" alt="Pause logo" width="160" /></p>

# Pause - *"A calm voice before you pay."*

**Pause** listens to a phone call or reads an SMS and warns older Indian users, in Hindi, Hinglish or Indian English, when it sounds like a scam: a fake bank KYC call, a "digital arrest", a courier-customs threat, a request for an OTP, UPI PIN or AnyDesk. It speaks the warning aloud, tells the person to hang up, and can alert a family member. Its built-in rule engine works fully offline; Gemini and Sarvam add a second opinion and better Hindi speech recognition when online.

**Track:** Everyday access (Scaler x Wispr Flow "India Runs on Voice").

## Run it

```bash
git clone https://github.com/tavishchaudhary007/pause.git
cd pause
docker compose up --build
```

Open **http://localhost:3000**.

**No keys and no `.env` are needed.** Rules, demo calls, live mic, SMS check, the `/call` room and the `/family` portal all work out of the box. With internet, the web app uses the hosted Pause Cloudflare Worker (where the Gemini and Sarvam keys live) for the AI second opinion and Sarvam speech-to-text. If the Worker is unreachable, Pause falls back to local rules and browser speech with no error. To use your own keys instead, see [Optional keys](#optional-keys).

| Mode chooser | Live mic + listening orb | Demo scam call | SMS check |
| :---: | :---: | :---: | :---: |
| ![Mode chooser](docs/screenshots/mode-selection.png) | ![Live mic with orb](docs/screenshots/web-live-mic-orb.png) | ![Demo call at 100](docs/screenshots/web-demo-call.png) | ![SMS check](docs/screenshots/web-sms-check.png) |

## What to try first

1. **A demo call.** Pick **Simple**, tap **डेमो कॉल चलाएं** (Run a demo call) and choose **Fake bank KYC**. The risk meter climbs to 100 and Pause tells you to hang up. Try the normal delivery and family calls too: they stay at 0.
2. **Live mic.** Tap **Live test: speak like a scammer** and say *"Aapka KYC expire ho gaya hai, OTP batayiye"*. No mic? Tap **Type phrase instead** and type it.
3. **SMS check.** Tap **SMS जांचें**, paste a suspicious SMS and tap **पढ़कर बताएं**.
4. **Two-tab call room.** Open **http://localhost:3000/call** in two tabs: **Create room** in one, **Join as Caller** in the other. Pause listens to the caller side.
5. **Family portal.** Open **http://localhost:3000/family**, enter the 6-digit code shown on Pause's home screen and tap **Get alerts**. A high-risk call sends an alert with the risk points, scam type and time only, never the transcript.

| Simple home | Family portal | Call room |
| :---: | :---: | :---: |
| ![Simple home](docs/screenshots/web-simple-home.png) | ![Family portal](docs/screenshots/web-family.png) | ![Call room](docs/screenshots/web-call-room.png) |

## Features

- **Two modes.** Simple: big text, one mic button, everything spoken. Standard: quiet Material 3 tabs (Home, History, Check SMS, Settings), light and dark themes.
- **Risk points, not probabilities.** Each matched rule adds fixed points (OTP, UPI PIN, AnyDesk/TeamViewer, KYC threat, CBI/digital arrest, urgency, secrecy, spoken digits), capped at 100. Yellow from 40, red from 70.
- **Mixed language.** Text is normalised before every rule match, so English, Devanagari, Romanised Hindi and Hinglish all hit the same rules, including spoken digits in both languages. The detected language comes from the transcript, not the UI setting.
- **Voice commands.** "Pause suno", "Kaat do", "Ye asli hai", "Asli tha", "Report karo", "Ruk jao" / "Band karo", "SMS check", and family setup.
- **Safe during real calls.** Call audio can never switch protection off: only exact "Kaat do" / "Ye asli hai" work during a call, after a tap or a second "haan". Pause ignores its own voice, and the score only rises during a call unless you mark it safe.
- **After the call.** Summary, "Was it real?", report to **1930** and **cybercrime.gov.in**, transcripts auto-deleted after 24 hours, parent PIN lock.
- **Family alerts.** Web Push on `/family`, FCM on Android, WhatsApp/SMS fallback.

| Standard home | Call summary | Settings and PIN lock |
| :---: | :---: | :---: |
| ![Standard home](docs/screenshots/standard-home-light.png) | ![Summary](docs/screenshots/standard-summary-dark.png) | ![Settings](docs/screenshots/standard-settings-dark.png) |

## Android APK

Real SIM calls need the Android app (a browser cannot hear a phone call).

1. Download the [preview APK](https://expo.dev/artifacts/eas/wW0w9z33SaVYG87beVnEAJd9_xi1WlA9CsSOh5R1C8k.apk) (EAS build, 30 Nov 2026) or build it: `npx eas build -p android --profile preview`.
2. Install it (allow "Install unknown apps"). On Android 13+, open App info → ⋮ → **Allow restricted settings**.
3. Settings → Accessibility → **Pause** → On. Allow microphone, phone and notifications.
4. During a call, put it on **speaker**. The Pause card shows the risk points and the reasons.

The APK is for sideloading. Google Play does not allow Accessibility services to capture call audio.

## Architecture

| Part | What it does |
| :--- | :--- |
| `src/engine/riskEngine.ts` | Rule engine: normalised text → matched rules → risk points |
| `src/engine/callSafety.ts` | In-call command gate, self-echo guard, score ratchet |
| `src/engine/overlayPipeline.ts` | Scoring for the Android call card |
| `server/index.js` | Express: serves the web app, `/api/*`, `/family` Web Push, `/ws/call` signalling |
| `worker/` | Cloudflare Worker: Gemini `/analyze`, Sarvam `/stt`, family pairing (KV), FCM |
| `modules/pause-audio` | Kotlin: Accessibility `AudioRecord` (16 kHz mono PCM16 WAV), Vosk offline STT, call card |
| `modules/pause-call-state` | Kotlin: call state, foreground service, notifications |

External services and fallbacks: [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md).

## Privacy

- Pause keeps no call audio. Each temporary WAV chunk is deleted right after transcription. A dev-only debug-audio switch (off by default, debug builds only) keeps short clips that auto-delete.
- Transcripts stay on the device and auto-delete after 24 hours. Family alerts carry risk points, scam type and time only.
- **What can leave the device:** audio chunks to Sarvam (when Sarvam STT is used), transcript text to Gemini (when the AI check is used), and browser speech audio to the browser vendor's speech service when Web Speech is used. Text is **not redacted yet**.
- Local rules and Vosk run fully on the device.

## Limitations

- **Real SIM-call transcription is experimental** and depends on the handset's audio routing. Android 10+ does not give normal apps the call audio; Pause records the phone's microphone hearing the speakerphone through an Accessibility service. What we found on a real call:
  - Online (Sarvam) transcripts were fluent Hindi that did not match what was said. Sarvam returns invented text for non-speech audio (we saw it in the web test too), and Pause was boosting the background noise between words by up to 12 dB. Noise is no longer boosted.
  - "Prefer on-device offline STT" switched Google's on-device recognizer, not Vosk, and that recognizer is silenced during calls. It now sends real-call audio to Vosk. The Vosk call card also never ended an utterance because silent packets were dropped; they are now sent as silence.
  - Voice commands fired on their own because, during a call, any phrase was treated as a command and matching was loose. Now only exact, confirmed "Kaat do" / "Ye asli hai" work during calls.
  - These fixes have not yet been re-tested on a real phone.
- **Not tested on these devices yet:** Pixel, Samsung, Xiaomi/Redmi/POCO, OnePlus/OPPO/Realme. All are pending.
- No measured accuracy figures. No bank integration, payment blocking or verified caller ID. No iOS call support.
- The block list is only a list on the phone of numbers you marked from a call summary. Pause never rejects or blocks a call; its call screening always lets calls through.
- The Worker's KV namespace ID in `worker/wrangler.toml` is a placeholder; the Docker web app does not need it.

## Optional keys

Copy `.env.example` to `.env`, fill in what you have, then `docker compose up --build`:

- `GEMINI_API_KEY`, `GEMINI_MODEL`: AI second opinion on `/api/analyze`.
- `SARVAM_API_KEY`: Sarvam saaras:v4 speech-to-text on `/api/stt`.
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`: fixed Web Push keys (a temporary pair is made otherwise).
- `EXPO_PUBLIC_WORKER_URL`: your own Worker; set it empty to use this server's `/api` instead of the hosted Worker.

Worker secrets: see `worker/.dev.vars.example` (`npx wrangler secret put <NAME>`).

## Develop

```bash
npm ci
npm run typecheck
npm test
npx expo start --web
```

## How we used Wispr Flow

_Add how the team used Wispr Flow while building Pause._

## Team

_Add team members here._

## Links

- Demo video (YouTube): _add link_
- Pitch deck (PDF): _add link_
- Live link: _add link_
