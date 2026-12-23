# App QA Checklist

Use this checklist for a structured app review before a release, after a
significant change, or when investigating a reported failure. It spans product
behavior, reliability, accessibility, security, and operations; it is
comprehensive for the current app, not a guarantee that every possible defect
has been anticipated.

Leave boxes unchecked until someone has performed the check and recorded
evidence. Mark an item **N/A** only with a reason. Automated tests, emulator
tests, and production/manual checks are different kinds of evidence and should
not be treated as interchangeable.

Related references:

- [Automated test coverage matrix](./automated-test-coverage-matrix.md) — what
  the current automated tests cover and known test gaps.
- [Failure checklist and remediation plan](./failure-checklist-and-remediation-plan.md)
  — deeper system risks, priorities, and phased remediation.

## Record each QA run

- [ ] Record app version/source commit and target URL.
- [ ] Record date, tester, device model, OS, browser/version, viewport, and
  network conditions.
- [ ] Record Firebase project/environment and whether the check used emulators
  or production.
- [ ] Record test account/room setup without saving passwords, private keys,
  guest tokens, or other credentials in the report.
- [ ] For each failure, capture steps to reproduce, expected/actual behavior,
  visible error text, severity, and a screenshot or sanitized log where useful.
- [ ] Re-run relevant checks after a fix and record the result; do not infer
  success from a passing build alone.

## Priority guide

- **P0 / release blocker:** data exposure, unauthorized actions, broken startup,
  lost/corrupt match state, or a critical path that prevents play.
- **P1 / high:** common flow broken, severe synchronization/recovery defect,
  unusable phone layout, or important accessibility barrier.
- **P2 / normal:** lower-impact edge case, polish, or coverage/operational gap.

## 1. Startup, navigation, and basic usability

- [ ] **P0 · Manual:** Open the production URL on a clean browser profile; verify
  the page loads without a blank screen, stuck overlay, or browser console
  exception.
- [ ] **P0 · Automated/manual:** Confirm local play remains available when
  Firebase is missing, unreachable, or guest authentication fails.
- [ ] **P1 · Manual:** Reload at the home screen and during an active local
  match; confirm the user reaches a predictable screen and no stale modal
  blocks interaction.
- [ ] **P1 · Manual:** Use browser Back, forward, and phone swipe navigation
  from home, setup, active local match, online lobby, and online match.
- [ ] **P1 · Manual:** Confirm Back pauses local play as intended and does not
  silently abandon or pause a synchronized online match.
- [ ] **P2 · Automated/manual:** Verify the title, favicon, logo, share-game
  link, and legacy entry URL.
- [ ] **P2 · Manual:** Check that every visible button has a clear action,
  progress state where needed, and no accidental double activation.

## 2. Local two-player gameplay

- [ ] **P0 · Automated/manual:** Start a local match and confirm both teams,
  questions, keypads, timer, and score are visible and usable.
- [ ] **P1 · Automated:** Exercise each enabled arithmetic operation and
  difficulty; verify displayed questions have valid, answerable results.
- [ ] **P1 · Automated/manual:** Submit correct, incorrect, blank, negative,
  long, and repeated answers; verify expected feedback, cooldown, score, and
  next-question behavior.
- [ ] **P1 · Automated/manual:** Check score increments, streak thresholds,
  power multiplier, rope movement, rope bounds, knockout, tie, and winner
  selection.
- [ ] **P1 · Manual:** Answer for both teams in quick succession and verify one
  team's input cannot affect the other team's answer or score.
- [ ] **P1 · Automated/manual:** End a match, inspect winner/stat text, start a
  rematch, and verify scores, timer, rope, streaks, questions, and overlays
  reset correctly.
- [ ] **P2 · Manual:** Enter long, empty, whitespace-only, and markup-looking
  team names; check validation, layout, and literal text display.
- [ ] **P2 · Manual:** Toggle sound on/off and verify controls accurately show
  the current state.

## 3. Computer opponent

- [ ] **P1 · Automated/manual:** Start computer mode and confirm the computer
  plays for the intended team while the human can still answer.
- [ ] **P1 · Manual:** Observe correct and incorrect computer answers across
  selected operations and difficulties; check it never submits for the human.
- [ ] **P2 · Manual:** Check computer activity does not freeze controls, distort
  the timer, or continue after match end/rematch.

## 4. Setup and timer choices

- [ ] **P1 · Automated/manual:** Check one-minute, two-minute, custom, and
  infinite time choices in every supported mode.
- [ ] **P1 · Manual:** Test custom minimum/maximum values, zero, negative,
  decimal, blank, non-numeric, and just-out-of-range input; expect clear
  validation without an invalid match.
- [ ] **P1 · Manual:** Change local and online time near expiry and verify timer,
  winner, and shared duration remain consistent.
- [ ] **P1 · Manual:** Confirm host-only online timer controls are enabled for
  the host and unavailable to guests.
- [ ] **P2 · Manual:** Check settings can be opened, changed, applied, cancelled,
  and dismissed by keyboard/touch without obscuring essential state.

## 5. Guest identity and room creation

- [ ] **P0 · Automated/manual:** Continue as a guest; verify a sensible
  prefilled display name, editable name, and safe handling of blank/long names.
- [ ] **P1 · Automated/manual:** Create a room and verify four-digit code,
  invite link, occupancy, team counts, host identity, and initial time.
- [ ] **P1 · Automated/manual:** Reload as a guest and host; confirm the guest
  releases their seat, the host closes the room for everyone, the page returns
  home, and no active room is restored.
- [ ] **P1 · Manual:** Open a saved invite link in another browser profile and
  verify the code is preserved and joining instructions are clear.
- [ ] **P1 · Manual:** Test invalid code, nonexistent code, expired room, room
  already playing, full room, denied database access, and transient network
  failure; messages should distinguish recoverable actions without exposing
  private room data.
- [ ] **P2 · Manual:** Test guest sign-in/name restoration after reload, storage
  disabled, malformed saved data, and a different browser/device.

## 6. Online joining, team assignment, and lobby

- [ ] **P1 · Automated/manual:** Join a V2 room as first guest; confirm default
  assignment opposes the Blue host when counts are tied.
- [ ] **P1 · Automated/manual:** Add players to an uneven roster; verify new
  players default to the least-populated team with capacity and ties prefer
  Red.
- [ ] **P1 · Automated/manual:** Verify the player can change teams in the
  lobby, only to a team with space, and the counts/roster update everywhere.
- [ ] **P1 · Automated/manual:** Fill one team and then both teams; verify full
  teams are unavailable, capacity is accurate, and an additional player gets
  a clear full-room message.
- [ ] **P1 · Automated/manual:** Race clients for the final slot; verify no
  over-allocation, stale UI is refreshed or clearly rejected, and the losing
  player can retry on the other team.
- [ ] **P1 · Manual:** Join and leave while other players are ready; verify
  roster, team balance, availability, and start eligibility update correctly.
- [ ] **P1 · Manual:** Confirm both teams need a ready player, every occupied
  seat must be ready, host alone can start, and replay readiness behavior is
  consistent.
- [ ] **P2 · Manual:** Check V1 room compatibility and its fixed one-player per
  team behavior.
- [ ] **P2 · Manual:** Copy/share invite links and confirm they contain only
  the intended room code and open the correct room.

## 7. Online match, synchronization, and recovery

- [ ] **P0 · Automated/manual:** Verify every player sees and controls only
  their own keypad/question, and accepted answers update the correct team.
- [ ] **P1 · Automated/manual:** Check synchronized countdown, scores,
  questions, timer, match completion, and winner across independent clients.
- [ ] **P1 · Manual:** Submit answers from multiple teammates at nearly the same
  time; check duplicate or delayed events do not double-score or corrupt state.
- [ ] **P1 · Automated/manual:** Reload or close a guest tab during lobby and
  play; confirm their seat is removed and remaining players get clear status.
- [ ] **P1 · Automated/manual:** Reload or close the host tab during lobby and
  active play; confirm the room and match close for all players and host
  recovery data is removed.
- [ ] **P1 · Manual:** Disconnect/reconnect each role, background/suspend a
  device, and restore network; verify a guest's seat is released and a host
  disconnect closes the room with clear status for all clients.
- [ ] **P1 · Manual:** Change timer while answers are arriving and near match
  end; confirm displayed time, scores, deadline, and winner agree.
- [ ] **P1 · Automated/manual:** Finish and replay in the same room; verify the
  roster remains, duration updates, all match state resets, and no old action
  affects the new match.
- [ ] **P1 · Manual:** Leave during lobby, play, and after match end as host and
  guest; verify documented room closure/forfeit behavior and remaining players'
  guidance.
- [ ] **P2 · Manual:** Test room expiry, legacy saved-room keys, and code reuse;
  verify reload starts at home and deleted rooms are never restored.

## 8. Security, privacy, and trust boundaries

- [ ] **P0 · Automated/manual:** Verify a stranger cannot read room membership,
  private host recovery data, profiles, or answer data outside the authorized
  rules.
- [ ] **P0 · Automated/manual:** Verify users cannot claim another player's
  seat, change their team/identity, submit actions for another UID, or write
  host-only match state.
- [ ] **P0 · Automated:** Verify Firebase rules enforce team capacity,
  readiness, valid room states, and ownership—not just disabled UI controls.
- [ ] **P0 · Manual/review:** Confirm no privileged service-account key,
  database secret, or credential is present in source, build artifacts, logs,
  screenshots, or issue reports. Firebase web config is public, not a secret.
- [ ] **P0 · Manual/review:** Keep the product described as casual and
  host-coordinated; do not imply competitive integrity, server authority, or
  resistance to a malicious host.
- [ ] **P1 · Review:** Consider four-digit code guessing, absence of server-side
  rate limits, guest identity persistence, room retention, and personal data
  before expanding audience or collecting more information.
- [ ] **P1 · Automated/manual:** Check malformed data, expired rooms,
  post-finish writes, cross-player writes, and concurrent duplicate identity
  claims against the security rules.

## 9. Accessibility and interaction

- [ ] **P1 · Manual:** Complete core setup, match, keypad, lobby, leave, and
  rematch flows using keyboard only; confirm visible focus and logical order.
- [ ] **P1 · Manual:** Check modal focus entry/return, Escape/back behavior,
  focus containment where appropriate, and no keyboard traps.
- [ ] **P1 · Manual:** Use a screen reader to verify names, labels, score,
  timer, readiness, errors, and dynamic status updates are understandable.
- [ ] **P1 · Manual:** Check contrast for text, controls, focus rings, disabled
  states, and team indicators; do not rely on color alone.
- [ ] **P1 · Manual:** Enable reduced motion and verify animation is reduced
  without losing essential information.
- [ ] **P2 · Manual:** Confirm touch targets, button spacing, disabled-state
  explanations, zoom, and text resizing are usable.
- [ ] **P2 · Manual:** Check user-provided names and status updates are announced
  once and not excessively.

## 10. Responsive layout and browser/device coverage

- [ ] **P1 · Automated/manual:** Check narrow phone width (including 320px),
  common phone sizes, tablet, desktop, portrait, and landscape.
- [ ] **P1 · Manual:** Check short screen heights, browser chrome/safe areas,
  zoom/reflow, and scrolling in setup, room, game, pause, settings, and victory
  screens.
- [ ] **P1 · Manual:** Use long names, full six-player rosters, error messages,
  and custom settings; verify no clipped controls or horizontal overflow.
- [ ] **P2 · Automated/manual:** Run supported Chromium/Firefox/WebKit tests
  and document the support matrix.
- [ ] **P2 · Manual:** Verify iOS Safari/Android browser Back/swipe, clipboard,
  share sheet, audio, viewport changes, and app resume after backgrounding.

## 11. Failure handling and Web APIs

- [ ] **P1 · Manual:** Simulate offline, slow, interrupted, and restored network
  during authentication, room create/join, answer, timer update, and leave.
- [ ] **P1 · Manual:** Verify Firebase permission/configuration errors are
  visible and actionable, with no silent success state.
- [ ] **P2 · Manual:** Deny clipboard/share/audio/storage permissions or remove
  API availability; verify a useful fallback and local play still work where
  applicable.
- [ ] **P2 · Manual:** Test rapid clicks and repeated requests; prevent duplicate
  rooms, joins, answers, and confusing loading states.
- [ ] **P2 · Review:** Ensure logs and telemetry avoid guest credentials,
  private answer keys, and unnecessary player data.

## 12. Build, deployment, and operations

- [ ] **P0 · CI:** Require local browser tests, emulator multiplayer/rules
  tests, dependency audit, and production build before Pages deployment.
- [ ] **P0 · Release:** Confirm required Firebase build configuration, deployed
  domain authorization, project ID, database URL, and intended GitHub Pages
  target.
- [ ] **P0 · Release:** Test and review Firebase rules separately from frontend
  deployment; confirm rules and frontend versions are compatible.
- [ ] **P1 · Production smoke:** After release, test the actual deployed URL
  with two independent browsers: guest auth, room create/join, team assignment,
  readiness/start, answers, timer, finish, rematch, guest reload, and host
  disconnect cleanup. Confirm frontend and Firebase rules are deployed
  together.
- [ ] **P1 · Operations:** Record source commit, frontend deployment, Firebase
  project/rules revision, smoke result, and any known limitation.
- [ ] **P2 · Operations:** Verify rollback/disable-online instructions,
  staging isolation, room/profile retention policy, and who owns production
  follow-up.

## Suggested execution order

1. Run automated checks: `npm test`, `npm run test:online`, `npm run build`,
   and `npm audit`.
2. Perform focused manual checks for changed features, then accessibility and
   responsive checks on supported devices.
3. Perform production smoke checks only after confirming the deployed build
   and Firebase rules are intended; do not create or alter production rooms
   without the release owner's authorization.
4. Triage every failure by severity, fix or document it, and rerun affected
   checks.
