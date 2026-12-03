# 🌍 Random Chat World

Free anonymous 1-to-1 **text & video chat** with random strangers — Omegle/OmeTV style.
Static frontend (HTML/CSS/JS) on **GitHub Pages** + **Firebase** (Anonymous Auth + Realtime Database) for matching & signalling + **WebRTC** for video.

**Live site:** https://chatmefar.github.io/

## Features
- Random 1-to-1 text chat & video chat, instant matching, Next / End buttons
- Camera & microphone on/off, anonymous use, live online count
- Report & block system, message length limit (500), spam guards
- 18+ age gate, Privacy Policy & Terms pages
- Chats are **not recorded**; messages are **not permanently stored**

## Setup (free — Firebase Spark plan)
1. Go to https://console.firebase.google.com (sign in with the project owner's Google account) → **Add project** → name it e.g. `random-chat-world`. Google Analytics is optional.
2. In the project: **Build → Authentication → Sign-in method → enable "Anonymous"**.
3. **Build → Realtime Database → Create database** (start in *locked mode*), then paste the rules from `database.rules.json` into the Rules tab and Publish.
4. **Project settings → Your apps → Web app (`</>`)** → register the app → copy the `firebaseConfig` values into `firebase-config.js` in this repo.
5. Push the repo to GitHub → **Settings → Pages → Deploy from branch: `main` / root**. Your site appears at `https://<username>.github.io/` (user site) — for this project the account is `chatmefar`, so: https://chatmefar.github.io/

## Files
| File | Purpose |
|---|---|
| `index.html` | All screens: home, searching, chat (text + video), age gate, report modal |
| `style.css` | Dark premium theme, blue/purple gradients, responsive |
| `app.js` | UI flow, age gate, validation, event wiring |
| `chat.js` | Firebase auth, presence, matching queue, realtime messages (Phase 3) |
| `webrtc.js` | WebRTC peer connection + Firebase signalling (Phase 4) |
| `firebase-config.js` | Your Firebase web config (fill in at Phase 2) |
| `database.rules.json` | Realtime Database security rules |
| `privacy.html` / `terms.html` | Privacy Policy / Terms & Conditions |

## Notes
- STUN uses Google's free public STUN servers. A **TURN** server is only needed for some strict networks; TURN can cost money — none is configured, and none will be added without the owner's permission.
- Test matching with two different browsers/devices (Phase 6).
