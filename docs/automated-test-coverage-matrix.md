# Automated Test Coverage Matrix

This matrix maps important app behaviors to the current automated tests and
high-value gaps. It is a practical release checklist, not proof that every
possible failure is covered. `[x]` means an existing automated check covers the
listed behavior; `[ ]` means more automated coverage is needed. Production and
assistive-technology checks are called out separately because emulator/browser
tests cannot prove them.

For a broader hands-on review across manual, production, accessibility, and
operational checks, see the [app QA checklist](./app-qa-checklist.md).

For the broader risk inventory and remediation priorities, see the
[failure checklist and remediation plan](./failure-checklist-and-remediation-plan.md).

## Test commands

| Command | What it checks |
| --- | --- |
| `npm test` | Local Chromium browser tests; online E2E is skipped unless the emulator test environment is enabled. |
| `npm run test:online` | Starts Firebase Auth/Database emulators, runs the multiplayer browser flow, and executes database rules tests. |
| `npm run test:online:e2e` | Runs the online Playwright flow; run through `npm run test:online` for emulator configuration. |
| `npm run test:rules` | Firebase Realtime Database authorization tests; expects the emulator on its configured port. |
| `npm run build` | Production Vite build. |
| `npm audit` | Dependency advisory check; also part of the Pages deployment workflow. |

## Coverage checklist

### Gameplay and match rules

- [x] Setup selections, operation toggles, difficulty, team names, keypad
  feedback, clear/submit, correct/wrong answers, cooldown, score, streak/power,
  rope movement, knockout, winner stats, and rematch
  (`tests/game.spec.js`, setup and controls test).
- [x] Each supported arithmetic operator produces an answerable question
  (`tests/game.spec.js`, arithmetic operations test).
- [x] Timed tie and timed winner selection based on rope advantage
  (`tests/game.spec.js`, timed match tests).
- [x] Computer opponent answers for Team Red
  (`tests/game.spec.js`, computer mode test).
- [ ] Cover rapid/double submissions, empty/negative/oversized answers,
  keyboard-only answer entry, and input arriving after a question changes.
- [ ] Assert exactly-once match completion and every reset invariant across
  rematches (scores, rope, streak, timer, pending actions, question IDs, and
  winner UI).

### Timer and match configuration

- [x] Select custom time and apply a live timer change without losing scores
  (`tests/game.spec.js`, custom time test; `tests/online.spec.js`, live timer
  update flow).
- [x] Expose two-minute and infinite timer options
  (`tests/game.spec.js`, timer options test).
- [x] Synchronize host-selected duration to online clients and use it in a
  same-room replay (`tests/online.spec.js`).
- [ ] Test custom minimum/maximum values, invalid/empty input, and values just
  outside limits.
- [ ] Test timer changes at zero/near-zero, answer-versus-deadline races,
  clock skew, suspended/background tabs, and recovery after device sleep.

### Online identity, lobby, and room lifecycle

- [x] Prefilled/editable guest name survives refresh; create a room and display
  its code and capacity (`tests/online.spec.js`).
- [x] Add players to both teams, show per-team/overall capacity, fill all six
  seats, and reject a further join with a clear full-room message
  (`tests/online.spec.js`).
- [x] Automatically place joiners on the least-populated open team, prefer Red
  for ties, preserve lobby team changes, and exercise concurrent joins near
  capacity (`tests/online.spec.js`).
- [x] Prevent selecting a full team and allow changing to the team with room
  (`tests/online.spec.js`).
- [x] Require every occupied seat to be ready before starting, including the
  V2 readiness authorization condition (`tests/online.spec.js`,
  `tests/rules.test.mjs`).
- [x] Leave a room and update the remaining roster (`tests/online.spec.js`).
- [x] Guest reload releases the seat; host reload closes the room and returns
  to the app home without restoring the match (`tests/online.spec.js`).
- [ ] Test expired/deleted rooms, cleanup of legacy saved-room keys, disabled
  storage, failed guest authentication, and actionable error messages.
- [ ] Test a failed/partial seat reservation, rollback failure, team change
  contention, simultaneous departures, and reconnects for host and guests.

### Online synchronization and action handling

- [x] Give each player their own keypad/question and synchronize team scoring
  from player-owned answers (`tests/online.spec.js`).
- [x] Synchronize countdown, timer changes, match end, and rematch
  (`tests/online.spec.js`).
- [ ] Test simultaneous answers, duplicate/reordered actions, stale question
  IDs, answers at match end, reconnect during a pending answer, and retries
  after a denied or failed publication.
- [ ] Test abrupt network loss/reconnect, device sleep, and offline periods
  against the disconnect policy on production-supported browsers.
- [ ] Test abrupt network loss/reconnect, device sleep, and offline periods
  against the disconnect policy on production-supported browsers.

### Firebase rules and authorization

- [x] Keep profiles private to their authenticated owner
  (`tests/rules.test.mjs`).
- [x] Cover V1 room-code/seat access, host-only match publication, private host
  recovery state, and player-owned answer action paths
  (`tests/rules.test.mjs`).
- [x] Enforce V2 team slot limits, player ownership, readiness before start, and
  a contested final slot (`tests/rules.test.mjs`).
- [ ] Expand rule cases for malformed profile/member fields, expiry boundaries,
  writes after match completion, and every room-child read/write boundary.
- [ ] Test multi-location duplicate-UID claims and other concurrent membership
  attempts; current sequential rule tests do not establish transactional
  uniqueness.

### UI, accessibility, and browser behavior

- [x] Fit the core game and online lobby on a narrow phone viewport
  (`tests/game.spec.js`, `tests/online.spec.js`).
- [x] Keep browser Back within the app and pause a local match
  (`tests/game.spec.js`); confirm online play continues while its menu is open
  (`tests/online.spec.js`).
- [x] Render player-provided victory names as literal text
  (`tests/game.spec.js`).
- [x] Check brand/favicon, share fallback when native sharing is unavailable,
  and legacy URL redirect (`tests/game.spec.js`).
- [ ] Add landscape, short-height, browser-zoom, and long-name checks across
  setup/lobby/match/pause/victory views.
- [ ] Add keyboard/focus, modal focus management, screen-reader announcements,
  contrast, reduced-motion, and touch-target checks.
- [ ] Add Firefox/WebKit smoke coverage and manual Safari/iOS verification if
  those browsers are in the supported device matrix.

### Failure handling, build, and release

- [x] Run local browser, emulator multiplayer/rules, dependency audit, and
  production build checks in the GitHub Pages workflow
  (`.github/workflows/deploy-pages.yml`).
- [x] Check sharing fallback and room cleanup on guest/host reload in browser
  tests.
- [ ] Inject network loss, permission denial, unavailable database, clipboard
  failure, missing Web Audio/crypto, and offline behavior; verify errors are
  actionable and local play remains usable.
- [ ] Add a deployment smoke checklist for the actual Pages URL and production
  Firebase rules/configuration after releases; emulator success alone does not
  validate production.
- [ ] Record and verify frontend commit, Firebase project, deployed rules
  revision, and smoke-test result together for each release.

## Current validation boundary

Automated browser tests currently run on Chromium. Firebase rules tests use the
local emulator. Neither proves real-device behavior, production connectivity,
or security guarantees beyond the tested rule cases. The app's online match is
host-coordinated and intended for casual play, not cheat-resistant competition.
