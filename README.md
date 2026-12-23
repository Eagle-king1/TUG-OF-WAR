# Tug of War: Math Arena

A two-team arithmetic game with local play and casual online matches. The production entry point is `index.html`; `ai_studio_code.html` remains as a compatibility entry point.

The deployed app includes V2 multi-member online play. The package version remains **1.2.3** and needs reconciliation with the deployed feature set.

## Run locally

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`). Stop the foreground dev server with **Ctrl+C** in that terminal. `npm run start` is an alias for the same server.

Other useful commands:

```sh
npm test             # Local-play browser tests
npm run test:online  # Firebase Auth/Realtime Database emulator and two-browser tests
npm run build        # Production build into dist/
npm run preview      # Serve the production build locally
npm audit            # Check dependency advisories
```

## Ways to play

- **Play with a friend:** Two players use the same device and separate team keypads.
- **Play the computer:** Play Team Blue while the computer answers for Team Red.
- **Online with a friend:** Continue as a guest, create or join a private room with its four-digit code/link, ready up, and play.

All modes support 1 minute, 2 minutes, a custom duration from 1–180 minutes, or infinity. In online rooms, the host selects the shared match time in the lobby, can change it during play, and can choose a new duration after a match ends. Applying a change during play resets the clock without resetting scores or questions; the host can start another match in the same room with the same roster.

Use **Share this game** to share the site URL. In a room, **Copy invite link** shares a link containing the room code.

On phones, browser Back/swipe navigates within the app instead of closing it. During a local match it opens a pause menu; online matches continue while the menu is open so both players stay synchronized.

## Online rooms and teams

1. A guest display name is prefilled automatically; edit it if you prefer, then continue. Firebase Anonymous Auth creates and restores the browser's guest identity and saved name.
2. Create a private room and share its code/link, or enter a friend's code.
3. In a V2 room, you are automatically assigned to the least-populated team with space; ties go to Red so the first player joining a Blue host starts on the opposing side. You can switch teams in the lobby if another slot is open. V1 rooms remain supported with their original one-player-per-team seats.
4. Every player readies up; the host starts after both teams have at least one ready player. Each online player answers their own question on their device. Correct answers contribute to their shared team score.
5. The host chooses the shared time limit. Answers and match progress synchronize live. After a match ends, the host can change the time and play again in the same room. Reloading, closing the tab, or losing the database connection counts as leaving: a guest releases their seat, while a host disconnect closes the room for everyone. Reload returns to the app home; rejoin with the room code if the room is still open.

Anonymous identities are tied to the browser and cannot be recovered on another device. Reload clears the active room session but keeps the guest profile/name in that browser. Local play remains available without Firebase configuration.

Room codes are four digits and code-only by design. That means only 10,000 possible codes, and Firebase Spark has no server-side rate limiting here; codes can be guessed. Use this only for casual play, and do not share sensitive information in rooms. The host coordinates online play, so matches are not cheat-proof or suitable for ranked play.

Online matches are **casual and host-coordinated**, not cheat-proof: on Firebase Spark, one player's browser coordinates shared match state. Do not use this architecture for ranked/competitive play or represent it as server-authoritative. Cloud Functions require Firebase Blaze; a trusted server would be needed for competitive integrity.

The Firebase Realtime Database emulator is configured by `firebase.json` and `database.rules.json`. `npm run test:online` starts the Auth and Database emulators, runs multi-browser flows and authorization-rule tests, then shuts them down. Rules should be tested locally before applying them to a live project.

After authenticating Firebase CLI with an account that has access to the project, apply the tested rules with:

```sh
npx firebase-tools deploy --only database
```

The default Firebase project is recorded in `.firebaserc`. Confirm the project shown by the CLI before deploying.

## Firebase configuration

The GitHub Actions build reads these repository **Actions secrets**:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_DATABASE_URL`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`

`VITE_FIREBASE_STORAGE_BUCKET` is optional unless Firebase Storage is added. The workflow passes the values into Vite at build time. Public Firebase web configuration—including the API key—is visible to visitors and is not an authorization secret. Use Firebase Authentication and restrictive Realtime Database rules to protect data. Never put a service-account private key or database secret in client configuration.

In Firebase Console, enable Anonymous Authentication and authorize the deployed site's domain. The production build intentionally fails in CI if required Firebase configuration is missing or incomplete.

`VITE_FIREBASE_DATABASE_URL` must be the full HTTPS database-instance URL copied from Firebase Realtime Database, such as `https://<instance>.firebaseio.com` or `https://<instance>.<region>.firebasedatabase.app`. The bare `https://firebasedatabase.app` domain is not a database URL; the build now rejects it.

## Hosting and release status

The GitHub Actions workflow in `.github/workflows/deploy-pages.yml` runs local browser tests, emulator-backed multiplayer and rules tests, dependency audit, and a production build before deploying `dist/` to GitHub Pages when changes are pushed to `main`.

The repository owner must enable **Settings → Pages → Build and deployment → GitHub Actions**. The workflow also needs the six required Actions secrets above. V1 is deployed and has passed a live two-browser smoke test at [the GitHub Pages site](https://eagle-king1.github.io/TUG-OF-WAR/).

See the [app QA checklist](./docs/app-qa-checklist.md) for a comprehensive review across product and operational parameters; [master-plan.md](./master-plan.md) for milestones, Spark limitations, release gates, and V2 team rules; [notes.md](./notes.md) for architecture decisions; the [automated test coverage matrix](./docs/automated-test-coverage-matrix.md) for existing checks and automation gaps; and the [failure checklist and remediation plan](./docs/failure-checklist-and-remediation-plan.md) for the risk review and prioritized follow-up.
