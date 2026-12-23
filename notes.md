# Project Notes

## Selected V1 architecture

- **Static hosting:** GitHub Pages; Vite builds the app from `index.html`.
- **Guest accounts:** Firebase Anonymous Auth. Identity persists in the same browser, but cannot be recovered on another device unless account linking is added later.
- **Realtime:** Firebase Realtime Database with restrictive rules tested using the local emulator.
- **Play modes:** Same-device local multiplayer, computer opponent, and online private rooms.
- **V1 online flow:** Guest sign-in → create/join a private room by code or link → select shared duration → ready up → play the original one-player-per-team match.
- **Timers:** One minute, two minutes, custom 1–180 minutes, or infinity; the chosen time synchronizes in online lobbies.
- **Sharing:** Share the public game link or copy a room-specific invite link.
- **Local mode:** Remains playable when Firebase configuration is unavailable or the player chooses local play.
- **Release limitation:** On the Spark plan, the host browser coordinates shared match state. This is casual play, not a cheat-resistant server-authoritative game. Cloud Functions require Blaze; competitive play needs trusted server-side validation.
- **V2:** Deployed: up to three fixed slots per team, player-selected teams, per-player questions, shared team scoring, and same-room rematches. The Spark backend remains host-coordinated casual play. See [master-plan.md](./master-plan.md).

Required build-time Firebase settings are listed in [README.md](./README.md). Client Firebase web configuration is public; database security rules and authentication provide access control. Never place service-account credentials or database secrets in browser code.

## App observations

- The existing game logic and UI are implemented in a single HTML entry document with inline CSS/JavaScript. Online support is separated into `src/online.js`.
- The local game includes arithmetic questions, scores, streak/power behavior, rope movement, timers, knockout, tie/win, rematch/restart/setup, sound, and touch-friendly keypads.
- The main page is `index.html`; `ai_studio_code.html` remains a compatibility entry point.
- `npm run dev` starts Vite in the foreground on port 5173. Stop it with **Ctrl+C** in that terminal; `npm run start` is an alias.
- `npm test` covers local browser behavior. `npm run test:online` exercises multiple browser sessions, uneven/full teams, and database rules against the Firebase emulators.
- V1 rooms use fixed blue/red seats. V2 rooms use `members/{team}/{slot}` and `availability/{team}/{slot}` with three fixed slots per team; database rules guard seat capacity and reject sequential duplicate-UID claims. As with all client-authored Spark rules, clients must not be treated as a trusted authority for competitive play.
- Online rooms use unique four-digit codes and fixed capacity. Code-only joining has just 10,000 possibilities and no server-side rate limiting on Spark, so codes are guessable and intended only for casual play.
- The host's answer-bearing snapshot is kept in a separate host-only database path; the public match snapshot does not contain answer values. Only the host can change the active timer, which restarts from the selected duration without resetting scores or questions. Reload/tab close/disconnect clears the online session: guests release their seat, while a host disconnect closes the room for everyone.
- Rooms expire after three hours, but Spark has no scheduled cleanup function. Expired records may require manual cleanup.
- Anonymous users cannot transfer their identity between devices. Email/social account linking and account recovery are future work.
- Accessibility and resilience remain important: keyboard focus, readable status announcements, reduced motion, narrow screens, offline/reconnect feedback, and understandable auth/database errors.
- Do not add classroom/student records, public chat, rankings, or analytics without deciding privacy, retention, moderation, and age-related requirements first.

## Deployment checklist

- Enable GitHub Pages with GitHub Actions as the source.
- Add the required Firebase client-config Actions secrets.
- Enable Anonymous Auth and authorize the Pages domain in Firebase.
- Run `npm test`, `npm run test:online`, `npm run build`, and `npm audit`.
- Deploy the reviewed `database.rules.json` only after local emulator tests pass.
- Confirm the deployed URL, sign-in, room creation/joining, ready-up, synchronized answers, guest seat cleanup, and host room closure on two independent devices.
- Do not claim V1 is live until both the deployment and live smoke test succeed.
