# Pause external dependencies (pitch deck notes)

Pause needs none of these to run. The Docker web app starts with no keys, and the local rule engine scores every call and SMS on the device.

| Dependency | Used for | Required? | Cost behaviour (rough) | If it gets costly or goes down |
| :--- | :--- | :--- | :--- | :--- |
| Google Gemini (`gemini-2.5-flash` on the server, Worker model set in `wrangler.toml`) | Second opinion on the last 30 s of call text or an SMS (`/api/analyze`) | Optional (`GEMINI_API_KEY`) | Pay per token; a call sends a short text about every 10 s | Final score is `max(rule score, AI score)`, so without Gemini the rule score is used. The app shows "key not set" and keeps working |
| Sarvam AI `saaras:v4` | Hindi/Hinglish/English speech-to-text for 5 s audio chunks (`/api/stt`) | Optional (`SARVAM_API_KEY`) | Pay per audio second | Web falls back to browser Web Speech, then typed input. Android falls back to on-device Vosk |
| Vosk models (`vosk-model-small-hi-0.22`, `vosk-model-small-en-in-0.4`) | Offline speech-to-text on Android, plus keyword spotting | Android only, free | Free (Apache 2.0); one-time download from alphacephei.com if not bundled | Runs fully on the phone with no network. If the download host is down and the model is not bundled, Android uses Sarvam (if online) or typed/scripted input |
| Browser Web Speech API (`hi-IN`, `en-IN`) | Live mic on the web demo | Optional, free | Free; audio goes to the browser vendor's speech service | Typed phrases go through the same rule engine |
| Firebase Cloud Messaging | Family push alerts to the Android app (sent via the Worker) | Optional (needs `google-services.json` + `FIREBASE_SERVICE_ACCOUNT_JSON`) | Free tier | WhatsApp/SMS share fallback; the web `/family` portal uses Web Push instead |
| Web Push / VAPID (`web-push` npm) | Family alerts on the `/family` web portal, plus a live SSE stream | Optional keys (`VAPID_*`) | Free; browser push services | Server makes a temporary key pair at startup. The SSE stream and alert list work without push |
| Cloudflare Workers + KV (`worker/`) | Hosted API for the Android app: analyze, STT, family pairing and alerts | Optional for Android; not used by the Docker web app | Free tier (100k requests/day), then low pay-per-use | Docker web uses same-origin `/api` on Express. Android keeps local rules + Vosk offline |
| Public STUN (`stun:stun.l.google.com:19302`) | NAT traversal for the `/call` WebRTC room | Needed only for `/call` across networks | Free | Two tabs on one machine or LAN still connect; signalling runs on `/ws/call` on the same server |
