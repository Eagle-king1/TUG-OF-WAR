# Tug of War: Online Multiplayer Master Plan

## Outcome

Turn the existing two-team math game into a deployed, two-player online game while preserving local play. The chosen first identity flow is Firebase Anonymous Auth, so identity persists in the same browser but is not recoverable across devices. Email/Google account linking, public matchmaking, rankings, and classroom administration are later follow-on work unless the owner changes scope.

## Working assumptions

- **Backend:** Firebase Authentication and Realtime Database on the user's existing project.
- **Web hosting:** GitHub Pages for the static app (free); the repository owner must enable Pages with GitHub Actions as the source.
- **Initial match model:** One authenticated player per browser/device, two players per private room, one player on each team.
- **Local game:** Keep local play usable if Firebase configuration is unavailable or the player chooses local mode.
- **No production secrets in the repository:** Firebase web configuration comes from GitHub Actions secrets at build time; Firebase service-account credentials stay server-side and are never exposed to the client.
- **Firebase web config:** Inject the web app configuration at build time from GitHub Actions secrets; never hard-code project values. Values embedded in a public browser bundle are discoverable and are not privileged secrets. Firebase Auth and Realtime Database rules—not secrecy of the web API key—must protect the project.
- **Sprint size:** Approximately one focused week per sprint. Calendar dates depend on access to Firebase and GitHub Pages settings.

## Sprint 1 — Frontend foundation (complete)

**Goal:** Make the existing app a reliable, buildable web entry point without changing the gameplay contract.

**Deliverables**

- Root URL opens the game.
- Development, production build, and production preview commands work.
- The legacy `ai_studio_code.html` URL remains usable.
- Existing local game behavior and responsive layout remain intact.
- GitHub Actions audits dependencies, runs Chromium browser tests, injects Firebase web config, builds, and deploys to Pages.

**Exit checks**

- `npm run dev` serves the game at `/`.
- `npm run build` succeeds.
- `npm run preview` serves the built app at `/`.
- `npm test` covers all arithmetic operators, correct/wrong/empty/cleared input, scores, streak/power, knockout, rematch/restart/setup, timed tie/win, sound, and phone-width layout.
- The production preview and the public Pages URL render the game.

## Sprint 2 — Guest accounts and profiles (implemented; release verification pending)

**Goal:** Add optional anonymous identity without blocking local play.

**Deliverables**

- Firebase project configuration and environment-variable example/documentation.
- Anonymous sign-in, sign-out, session restoration, and explicit auth/network error states.
- Basic profile with a validated display name.
- Realtime Database data model and restrictive rules for profile access.

**Exit checks**

- An anonymous user can sign in, refresh, and sign out.
- Same-browser session identity persists; the UI explains that anonymous accounts cannot be recovered on another device.
- A user can only read or edit their own private profile data.
- Missing backend configuration produces a helpful local-play fallback, not a broken app.

**Dependency / input needed:** Owner has confirmed Anonymous Auth and authorized the Pages host. The owner must make all six required `VITE_FIREBASE_*` repository secrets available to Actions; the current live-site config probe found the previous build had none.

## Sprint 3 — Private rooms and lobby (implemented; release verification pending)

**Goal:** Let two authenticated anonymous players find each other and agree on a match.

**Deliverables**

- Authenticated room creation and short, collision-resistant join codes.
- Join-by-code flow with explicit invalid/full/expired room feedback.
- Lobby with player/team slots, readiness, host ownership, and shared match settings.
- Room expiry and cleanup policy; database authorization policies.

**Exit checks**

- Two separate browser sessions can create and join one room.
- Third-party users cannot read or join a room without authorization.
- Both players see the same lobby and match settings in realtime.

## Sprint 4 — Host-coordinated casual match (implemented; release verification pending)

**Goal:** Synchronize casual online rounds within Firebase Spark's no-billing constraint, without implying trusted server authority.

**Deliverables**

- Restrictive Realtime Database rules so participants can only submit their own answer actions and cannot directly rewrite another player's profile or room membership.
- A host-client coordinator that shares questions and match state to both authorized players.
- Realtime publication of public match state and a host-only answer-bearing recovery snapshot.
- Host-only match-state writes and player-scoped answer actions. Room recovery after reload was intentionally removed: a guest disconnect releases their seat and a host disconnect closes the room.
- Clear product disclosure that a room host controls the shared game state and can cheat; do not describe Spark-only matches as server-authoritative or competition-grade.

**Exit checks**

- Two devices see identical questions and match state.
- Non-host participants cannot rewrite room ownership or another player's inputs.
- Emulator tests cover authorized and unauthorized room, profile, match-state, private snapshot, and action writes.
- Limitations of the host-coordinated model are documented; production competitive play remains blocked until trusted server compute is approved.

## Sprint 5 — Reconnection, rematches, and history (partial)

**Goal:** Make matches resilient and give players useful results.

**Deliverables**

- Presence and disconnect/reconnect states.
- A documented reconnect window and behavior after expiry.
- Rematch consent and fresh match state.
- Persisted match results and basic history/statistics with privacy-aware access.

**Exit checks**

- Reload returns to home and clears the active room session; server-side disconnect cleanup releases guest seats or closes host-owned rooms.
- Both players agree before a rematch begins.
- Only authorized participants can read private match details.

## Sprint 6 — Hardening and private beta (in progress)

**Goal:** Prepare the MVP for real users and a public preview deployment.

**Deliverables**

- Security review of database policies, functions, validation, and exposed configuration.
- Accessible loading, offline, error, and reconnect states.
- Mobile/tablet and reduced-motion checks.
- Two-device end-to-end test checklist and basic operational logging.
- Preview deployment, production configuration guide, and rollback steps.

**Exit checks**

- A complete room-to-result match passes on two independent devices.
- No server secrets are present in client bundles or Git history.
- Error, disconnect, room-expiry, and unauthorized-access cases are exercised.
- Owner approves the hosting target and privacy/retention policy before production launch.

## After MVP (not in the initial release)

- Random matchmaking, friend lists, ratings, leaderboards, spectators, tournaments, classroom dashboards, assignments, moderation, and analytics.
- Add these only after the private-room loop is stable and real-user feedback validates the need.

## Version 2 — Multi-member teams (deployed; operational hardening ongoing)

V2 retains private four-digit rooms and adds player-selected teams while preserving V1 local/computer play and compatibility with unexpired V1 rooms.

### Roster and lobby

- Support up to **six players total**, with a fixed maximum of **three players per team**. Teams may be uneven; a match requires at least one ready player on each team.
- Joining players choose a team with an available slot. Full teams are disabled in the lobby UI; Firebase rules reject occupied slots and sequential duplicate-UID claims. As noted below, simultaneous duplicate identity claims are not a competitive-integrity guarantee.
- Players can switch teams in the lobby only when the destination has capacity. Team membership is locked when the host starts.
- Every joined player must ready up in the lobby UI before the host can start.
- New V2 membership uses `members/{team}/{slot}` and `availability/{team}/{slot}`. The legacy `players/blue` and `players/red` paths remain available only for V1 rooms.

### Per-player match play

- Each authenticated player gets a private question state and submits only an answer action under their own UID.
- A correct answer adds one team pull, with the existing personal streak power rule applied per player. Team score and match totals are shared.
- Public match snapshots contain each player's question text and ID but never the answer. The host-only recovery snapshot holds answer keys.
- If a non-host leaves during a match, their state is removed; the opposing team wins by forfeit if the departing player was the last member on their team. The host still coordinates the casual match, so this is not cheat-proof or suitable for ranked play.
- Test coverage includes uneven rosters, full-team exclusion, last-slot races, player-owned answer actions, disconnect cleanup, leaving, and V1 compatibility.

These V2 product rules are deployed. Match play remains intentionally simple and Spark-compatible; synchronized-round scoring and competitive server authority are out of scope.

## Risks and decisions to revisit

- **The client is untrusted:** Realtime subscriptions deliver state; they never authorize a move. Online scoring, questions, timers, and winners must be committed by an authoritative, validated transaction.
- **Simultaneous actions and retries:** Lock or version match state in the same transaction that validates an action. Require an action ID/sequence so retries cannot award a second point. Reject stale question IDs and finished/expired matches.
- **Realtime ordering and reconnects:** Include a monotonically increasing state version. On reconnect, fetch the canonical snapshot and ignore older events; do not reconstruct truth from a partial event stream.
- **Authorization and data leaks:** Firebase Realtime Database rules are the access-control boundary. Test unauthorized reads/writes, non-member room access, cross-player profile access, and room membership explicitly. Never expose a service-account private key or trust a client-supplied user/team identity.
- **Room-code guessing and abuse:** Use random, expiring codes; enforce per-user and network-aware rate limits; do not reveal whether arbitrary accounts or private rooms exist; cap room size and clean up abandoned rooms.
- **Timers and server restarts:** Store authoritative deadlines as server timestamps. Treat browser clocks and intervals as display-only; recover timers and match state from persisted server data after restart.
- **Network loss and provider outages:** Keep the local game usable; show clear offline/reconnecting/error states; retry only idempotent operations; define when a match pauses, resumes, or expires. Test websocket-blocked networks.
- **Authentication abuse:** Enable provider protections such as email confirmation, password recovery, and rate limits appropriate to the audience. Avoid leaking account existence in errors. Keep sessions out of custom local storage where provider-managed secure handling is available.
- **Secrets and supply chain:** Inject web config from Actions secrets without committing it. Keep service-account and hosting credentials out of the client. Pin dependencies with a lockfile, audit them, and review client bundles for accidental privileged credentials.
- **Privacy and minors:** Collect the minimum data needed; do not add chat, public profiles, or student roster data to the MVP. Set retention and account-deletion behavior before beta. If used in schools or by minors, get the owner's policy/legal review before enabling accounts.
- **Schema changes and recovery:** Version the RTDB rules and data shape; validate rule changes in the Firebase Local Emulator Suite first; use backward-compatible changes where possible; take or confirm backups before production changes; document rollback/forward-fix steps.
- **Cost, capacity, and abuse traffic:** Check current provider quotas, expected concurrent rooms, database connections, edge/function limits, and region latency. Add request limits and basic usage/latency/error monitoring before public launch; set billing alerts or hard limits where available.
- **Browser and accessibility:** Test current desktop and mobile browsers, touch, keyboard focus, reduced motion, narrow screens, and screen-reader status announcements. Do not rely on color alone for teams or answer feedback.
- **Deployment correctness:** Keep dev, preview/staging, and production configuration separate. Check root and legacy URLs, HTTPS, environment variables, cache behavior, direct deep links, and rollback before announcing the site.
- **Provider and host choice:** Firebase plus GitHub Pages is the selected direction; check region, service limits, pricing, and support before launch. The repository owner must enable Pages.

## Verification strategy and release gates

1. **Local baseline:** Build and serve both the root URL and legacy game URL; verify local play and check JavaScript syntax.
2. **Domain logic:** Add focused tests for question generation, answer acceptance, score/streak rules, rope bounds, match end/tie, and the 3-answer power pull. Assert invariants, not implementation details.
3. **Database/security:** Test versioned Realtime Database rules in the Firebase Local Emulator Suite with anonymous users, a participant, a non-participant, and another account. Verify rules reject duplicate, stale, unauthorized, malformed, and post-match writes.
4. **Realtime integration:** Exercise two independent sessions; verify same room/question/state version, concurrent submissions, event duplication/out-of-order delivery, reconnect snapshot recovery, and no unauthorized room events.
5. **Failure injection:** Test refresh, short/long network loss, websocket blocked, API timeout, function/database error, player leaves, room expires, host disconnects, late answer, duplicate retry, and server restart. Ensure each outcome is explicit and state remains consistent.
6. **Pre-release checks:** Build preview with staging variables, inspect the bundle for secrets, run dependency/security checks, test representative phones/tablets/desktops, and complete one full two-device match plus a rollback rehearsal.
7. **Production gate:** No public account/multiplayer launch until the owner enables GitHub Pages, configures the Firebase web app/Auth, confirms privacy/retention expectations, and all security/recovery checks pass. No service-account private key may enter the client bundle or repository.

## Firebase free-tier architecture decision

The selected backend is the existing Firebase project and Realtime Database on Spark. Cloud Functions require Blaze, although eligible usage has no-cost quotas. The V1 implementation is explicitly host-coordinated casual play; Realtime Database rules are not a substitute for trusted server validation.

If competitive play becomes a requirement, decide between:

1. **Stay on Spark:** Build a limited casual multiplayer mode with strict RTDB rules and explicitly document what cheating cannot be prevented. Do not claim server-authoritative gameplay.
2. **Enable Blaze:** Use a trusted Cloud Function/transaction for question selection, scoring, deadlines, idempotency, and winner decisions. Set billing alerts and quotas first; no-cost quotas do not guarantee a zero bill.

This billing/anti-cheat choice is a launch blocker for competitive online matches. Never add a service-account key or privileged database secret to client config.

## GitHub Actions client configuration

The build workflow reads these repository Actions secrets and passes them to Vite; no Firebase values are committed in source:

- Required for Firebase Auth + Realtime Database: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_DATABASE_URL`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, and `VITE_FIREBASE_MESSAGING_SENDER_ID`.
- Optional unless Firebase Storage is added: `VITE_FIREBASE_STORAGE_BUCKET`.

The Firebase web API key and app identifiers are public client configuration after build. Apply Firebase API-key restrictions where appropriate, authorize the deployed domain, and rely on Auth and database rules for data security. Do not create a `FIREBASE_SERVICE_ACCOUNT` or database-secret client variable.

## Release runbook

- Use separate Firebase development/staging and production projects where practical.
- Configure redirect URLs, allowed origins, email settings, hosting variables, and database policies per environment.
- Apply reviewed Realtime Database rules; verify them in the Firebase Local Emulator Suite.
- Deploy a private preview and complete smoke, security, and two-device checks.
- Confirm backup/restore and rollback or forward-fix procedure.
- Promote the same reviewed build to production; run health and sign-in/match smoke checks.
- Monitor errors, latency, auth failures, match completion, and provider usage. Keep analytics minimal and avoid logging credentials, answers tied to identifiable players, or sensitive profile data.
- If a critical integrity or privacy issue appears, disable online match creation/auth entry points while preserving local play; repair and redeploy after regression checks.

## Execution status

- Sprint 1 (frontend foundation) is complete: Vite dev/build/preview, root entry, compatibility entry, local browser tests, and GitHub Pages workflow.
- Sprint 2 (guest identity/profile) is implemented using Firebase Anonymous Auth and private profile rules.
- Sprint 3 (private room/lobby) is implemented with four-digit invite codes, fixed blue/red seats, readiness, invite links, and host start. Four-digit codes are guessable without server-side rate limiting, so this is casual play only.
- Sprint 4 (casual synchronized match) is implemented with host coordination, player-scoped answer actions, host-only state publication, and private host-only answer snapshots. Refresh recovery is intentionally not supported.
- V2 is deployed and verified: fixed three-slot teams, capacity-aware team selection, lobby team switching, individual questions/actions, team score aggregation, same-room rematches, and legacy V1 room compatibility. Continue production smoke tests and operational hardening.
- Baseline V1 verification passed: 6 browser tests, the two-browser emulator flow, 3 database authorization tests, production build, and dependency audit (0 vulnerabilities). V1.1 adds focused tests for the new features.
- GitHub Actions now runs local browser tests, emulator-backed multiplayer/rules tests, dependency audit, and the production build before deployment.
- V1 frontend source and corrected Firebase client configuration were initially deployed to GitHub Pages by successful workflow run `46160078753`; V2 frontend and rules have since been deployed and verified through CI and emulator tests.
- Production Realtime Database rules were updated for V2 membership and same-room rematches after emulator verification. Production two-browser smoke tests remain a release validation item.
- The production `VITE_FIREBASE_DATABASE_URL` build guard prevents deploying a bare Firebase domain instead of the full database-instance URL.
- V1.0.0 remains tagged as the baseline release. The deployed app includes V2, but `package.json` still reports version 1.2.3 and should be reconciled before the next tagged release.
- Sprint 5 is partial: same-room rematches and reload cleanup are implemented; broader abrupt-disconnect guarantees and match history remain open.
- Sprint 6's V1 release checks are complete; extended operational hardening and post-launch monitoring remain ongoing responsibilities.
- Version 1.1 adds same-device local play, an automated computer opponent, app sharing, and synchronized online timing choices (1 minute, 2 minutes, custom 1–180 minutes, or infinity). Updated Realtime Database rules were deployed after emulator validation.
