# Failure Checklist and Remediation Plan

## Scope and current state

This is a risk-based review of the current static Vite app, its inline game logic,
Firebase Realtime Database integration and rules, and the existing automated
tests. It is a practical checklist, not a proof that every possible failure has
been found.

The app supports local, computer, and online play. Online V2 allows up to three
players on each team, but the Firebase Spark architecture is host-coordinated:
the host's browser validates answers and publishes shared match state. It is
intended for casual play, not as a cheat-resistant or server-authoritative game.

The V2 frontend and database rules are deployed. The package version still says
`1.2.3`; release/version metadata should not be read as a reliable description
of the deployed feature set until it is reconciled.

Checklist markers:

- `[x]` Existing automated coverage or an existing mitigation was verified in
  the repository. This does not mean every edge case is closed.
- `[ ]` Open risk, missing validation, operational decision, or follow-up work.

Priority meanings:

- **P0** — resolve before describing online play as secure/competitive or
  substantially widening its audience.
- **P1** — high-value reliability or user-facing issue for the current casual
  app.
- **P2** — important coverage, usability, or operational improvement.

## Checklist

### Existing safeguards and verified flows

- [x] Team capacity is limited to three fixed slots per team, with full teams
  disabled in the join UI and capacity shown in the lobby.
- [x] Emulator rules tests cover V1 room access, V2 slot ownership/capacity,
  player-owned answer paths, and a contested-slot claim.
- [x] Browser E2E covers a multi-member room, full-team UI behavior, individual
  keypads/answers, host timer changes, guest reload seat cleanup, host active
  room cleanup on reload, leaving, and a same-room rematch after changing the
  duration.
- [x] Browser E2E fills all six V2 seats, verifies capacity reporting, and
  confirms a full room rejects additional players with a clear message.
- [x] The host can reopen the room after a match, change its duration, and
  replay with the same roster; this transition and corresponding rule writes
  have local regression tests.
- [x] Local browser tests cover core play, arithmetic operators, timers,
  computer mode, narrow viewports, browser Back, sharing, and the legacy URL.
- [x] Production build and GitHub Pages deployment are exercised by CI.
- [x] Firebase rules have been deployed separately from the Pages frontend.
  Keep that distinction visible in release operations.

### P0 — trust, authorization, privacy, and abuse boundaries

- [ ] **Host authority:** Document and test what happens when the host refreshes,
  closes the tab, loses connectivity, or tampers with client state mid-match.
  Current answer validation, scoring, timer, and winner decisions run in the
  host browser, so a host can cheat or strand a match. Keep the product labeled
  casual; use a trusted backend before offering competitive play.
- [ ] **Concurrent duplicate identities:** Test simultaneous multi-location
  writes attempting to put the same authenticated UID in multiple V2 slots.
  Current rules reject sequential duplicate claims, but a multi-location write
  can evaluate against pre-write state. Enforce uniqueness transactionally on a
  trusted backend if it must be a security guarantee.
- [x] **Readiness enforcement:** V2 rules now require every occupied slot to
  be ready before starting or replaying, matching the client policy. Emulator
  tests verify that one unready teammate blocks the transition.
- [ ] **Room-code discoverability:** Four-digit codes have only 10,000
  possibilities, and authenticated users can read room metadata. There is no
  server-side rate limiting on Spark. Keep rooms casual and avoid sensitive
  data; if abuse or privacy becomes material, add stronger invite credentials
  and backend-enforced throttling.
- [ ] **Member authorization matrix:** Expand rule tests for non-members reading
  every room child, cross-player writes, host writes to participant action
  queues, expired rooms, malformed profile/member fields, and writes after
  match completion. The current host-coordinated design inherently trusts the
  host for scoring.
- [ ] **Client-bundle integrity:** Keep checking production bundles and source
  history for privileged credentials. Firebase web configuration is public;
  service-account keys and other privileged secrets must never enter browser
  code or Pages artifacts.

### P1 — room lifecycle, joining, synchronization, and recovery

- [x] **Room creation errors:** `createRoom` now checks whether a denied code
  is actually occupied before retrying; a rules denial gets a specific
  actionable message instead of being mistaken for a collision.
- [ ] **Seat reservation consistency:** Joining writes a member record and its
  availability flag separately. Test tab closure, network failure, and
  rollback failure between the writes. Make reservation atomic or add a
  recoverable reconciliation path so stale availability cannot mislead users.
- [ ] **Last-slot and stale availability behavior:** Exercise two real clients
  racing for the same final slot, stale UI counts, and a failed seat claim.
  Ensure the losing client refreshes team counts and receives a clear
  "choose another team" message.
- [x] **Reload/connection teardown policy:** Reload or tab close is treated as
  leaving. A guest seat is removed; host disconnect closes the room, including
  during active play. E2E covers guest reload and host active-match reload.
- [ ] **Abrupt disconnect resilience:** Exercise brief/long network loss,
  reconnect, device sleep, browser background throttling, and connection
  flapping. Confirm server-side cleanup triggers as expected and all clients
  receive a clear closed/left state. A transient disconnect also counts as
  leaving under the chosen policy.
- [x] **Partial match publication:** Public match state and the private
  recovery snapshot now use one atomic multi-location database update, so one
  cannot succeed without the other.
- [ ] Inject denied/failed atomic writes and verify the host reports failure,
  does not advance local state as if publication succeeded, and can retry or
  recover.
- [ ] **Event ordering and duplicate actions:** Test multiple teammates
  answering at once, stale question IDs, delayed/reordered action events,
  duplicate submissions, and answer delivery during match end/rematch. Add
  action identifiers/state versions and idempotent processing where required.
- [ ] **Finished-room lifecycle:** Decide whether one guest leaving a finished
  room should close the entire room; currently room cleanup is host-coordinated.
  Run a production two-device check of the covered same-room rematch flow after
  the deployed frontend and rules changes.
- [ ] **Room expiry and cleanup:** A three-hour expiry is checked by clients,
  but Spark does not run scheduled cleanup. Test exact expiry boundaries,
  restore attempts after expiry, code reuse, and abandoned records. Add
  scheduled cleanup only if the chosen Firebase plan supports it.
- [x] **Reload behavior:** Remove legacy saved-room state on startup and do not
  restore deleted, expired, or active room sessions after reload.
- [ ] **Storage edge cases:** Test malformed local storage and
  storage-disabled/private browsing behavior; preserve guest profile/name and
  provide actionable errors if storage cleanup itself fails.
- [ ] **Readiness lifecycle:** Test players joining/leaving while others ready,
  stale readiness after room restore, team changes, and rematches. Make it
  explicit whether players must ready again for each replay.
- [ ] **Error surfacing:** Room-creation rule denial now has a distinct
  message. Continue separating full team, expired room, unauthorized action,
  unavailable database, and transient network failure without leaking private
  room existence to unauthenticated callers.

### P1 — gameplay and timer correctness

- [ ] **Core game invariants:** Add focused tests for score/streak/power-pull
  rules, rope bounds, knockout, tie, winner selection, and exactly-once match
  completion. Keep local, computer, and online behavior aligned where intended.
- [ ] **Timer boundaries:** Test 1-minute, 2-minute, custom min/max, infinity,
  invalid/empty input, changing duration at zero/near-zero, and simultaneous
  answers at the deadline. Verify visible time and winner agree across
  devices.
- [ ] **Clock and suspension behavior:** Online deadlines use client wall-clock
  time and the host browser drives updates. Test clock skew, daylight/clock
  changes, background tab throttling, device sleep, and timer restoration.
  A trusted server timestamp is needed for competitive timing.
- [ ] **Timer update races:** Test host changing time while answer actions or
  match completion are being processed. Ensure the shared duration, deadline,
  displayed timer, and saved recovery snapshot cannot disagree.
- [ ] **Rematch state reset:** Confirm scores, rope position, question IDs,
  timers, winner modal, pending answers, lock/cooldown state, and host recovery
  data all reset exactly once while preserving room membership and selected
  duration.
- [ ] **Input resilience:** Test rapid key presses, empty/negative/oversized
  answers, keyboard input, double submit, pending answer during disconnect,
  and stale input after a question changes.

### P2 — frontend, accessibility, and device compatibility

- [ ] **Responsive layout:** Test real phone/tablet sizes, landscape, short
  viewport heights, browser zoom, and long translated/display names across the
  home, setup, room, match, pause, and victory views. Ensure no controls are
  clipped or unreachable.
- [ ] **Keyboard and assistive technology:** Verify focus visibility and
  movement, modal focus containment/restoration, keyboard-only play, screen
  reader announcements, and labels for dynamic status. Dialog semantics exist
  on some modals but need a full end-to-end audit.
- [x] **Zoom and motion accessibility:** User scaling is no longer disabled,
  and reduced-motion styles are present.
- [ ] Verify WCAG zoom/reflow and the reduced-motion behavior in supported
  mobile and desktop browsers.
- [ ] **Contrast and non-color signals:** Measure text, status, focus, and team
  contrast. Ensure correct/wrong states and team identity do not depend only on
  color or animation.
- [ ] **Browser matrix:** Current Playwright config runs Chromium. Add smoke
  coverage for Firefox/WebKit or document why unsupported, and manually verify
  Safari/iOS clipboard, sharing, audio, viewport, and Back behavior.
- [x] **DOM content safety:** Victory stats now use DOM construction and
  `textContent` for player-entered names; a markup-like team-name regression
  test verifies literal text rendering.
- [ ] Continue auditing any future dynamic HTML or templated user content.
- [ ] **Storage and Web API availability:** Test unavailable clipboard/share,
  Web Audio, `crypto`, local storage, and offline behavior. Fail gracefully
  without disabling local play.
- [ ] **Interaction accessibility:** Review mobile touch targets, disabled
  button explanations, loading/working states, and prevention of accidental
  duplicate room creation/joining.

### P2 — build, deployment, documentation, and operations

- [ ] **Frontend/rules release skew:** Pages and RTDB rules deploy separately.
  Add a controlled rules deployment/checklist or release gate so a frontend
  requiring new rules is not promoted before the matching rules are active.
  Validate the Firebase project ID and database URL before every production
  deploy.
- [ ] **Staging isolation:** Use a separate staging Firebase project and
  preview configuration for destructive rule/schema testing; verify CI cannot
  accidentally target production.
- [ ] **Deployment smoke test:** After each release, use two independent
  browsers to test guest auth, room creation/joining, team availability,
  ready/start, answers, timer changes, guest reload, host disconnect cleanup,
  match end, rematch, leave, and expiry. Emulator success alone does not prove
  production configuration.
- [ ] **Release metadata and docs:** Align `package.json` version, README,
  notes, master plan, Git tags, Pages bundle, and deployed rules state. Do not
  describe the deployed V2 build as an undeployed V1 release.
- [ ] **Dependency and CI health:** Keep lockfile installation, dependency
  audit, browser tests, emulator rules tests, and production build required.
  Review dependency updates and workflow action changes.
- [ ] **Operational signals:** Add privacy-minimal monitoring for auth,
  permission-denied, room join/create failures, reconnects, match completion,
  and deploy health. Do not log guest credentials, answer keys, or sensitive
  player data.
- [ ] **Support and rollback:** Document how to disable online entry while
  preserving local play, roll back frontend assets, restore database rules,
  and handle a broken live schema/rules release.
- [ ] **Retention and privacy:** Decide how long rooms, profiles, and guest data
  remain, how users request deletion, and whether the app is appropriate for
  minors/classrooms before expanding its audience.

## Implementation plan

### Phase 1 — Close immediate product and release gaps

1. Reproduce the current deployed flow with two real browsers and record the
   exact frontend commit, Firebase project, and active rules revision.
2. [x] Fix room-creation error classification so a rules/configuration failure
   is not retried as a room-code collision.
3. Decide and document the intended post-match readiness and guest-leave
   behavior; add E2E assertions for both.
4. Reconcile package version and deployment status in README, notes, and
   master plan.
5. Add a release checklist that explicitly gates frontend promotion on a
   matching, emulator-tested Firebase rules deployment.

**Exit criteria:** production smoke passes on two independent clients; expected
room create/join/rematch behavior is demonstrated; failures show a useful
message; project and deployed revision are recorded.

### Phase 2 — Strengthen room lifecycle and recovery

1. Make V2 slot reservation atomic or implement an idempotent reservation
   protocol with safe repair for orphaned member/availability records.
2. [x] Add tests for six-player rooms, both teams full, and contested last
   slots. Failed reservation rollback, team switching under contention, and
   simultaneous player departures remain open.
3. [x] Define the disconnect transition: guest disconnect removes their seat;
   host disconnect closes the room; reload starts from home without restoring
   the room.
4. Test client/network reconnect against that leave-on-disconnect policy;
   reject stale snapshots and make answer handling idempotent where needed.
5. [x] Make public match state and host recovery state one atomic
   multi-location update. Add failure-injection coverage for a denied update.
6. Define and test expiry, stale saved-room cleanup, and abandoned-room
   retention.

**Exit criteria:** automated state-transition and fault-injection tests cover
the lifecycle; reconnects converge to the current state; no seat is silently
lost or over-allocated.

### Phase 3 — Decide and enforce the security boundary

1. Decide whether the app remains casual-only. If yes, keep the host-authority,
   guessable-code, and rate-limit limitations plainly documented.
2. If stronger integrity is required, move question generation, answer
   validation, scoring, deadlines, room throttling, and membership uniqueness
   to a trusted backend before adding ranked play.
3. [x] Close the rule/UI readiness mismatch by requiring every occupied V2
   seat to be ready before start or replay.
4. Extend rule tests to cover multi-location duplicate UID claims, every
   room-child read/write boundary, malformed values, expired rooms, and
   post-match actions.
5. Review the deployed rules against the source rules after each release.

**Exit criteria:** security claims match the actual backend trust model, and
all documented authorization invariants have emulator tests.

### Phase 4 — Improve browser and accessibility resilience

1. [x] Add reduced-motion support and restore browser zoom. Review all modal
   focus/keyboard/screen-reader behavior separately.
2. [x] Replace victory-stat HTML interpolation with safe DOM construction and
   add a markup-like-name regression test. Keep auditing future insertion paths.
3. Expand viewport and browser coverage, including landscape/short screens
   and at least one WebKit-based run.
4. Test clipboard/share/audio/storage failures and ensure local play remains
   available where possible.

**Exit criteria:** accessibility checks and browser smoke tests pass for the
supported device matrix; no critical layout clipping, keyboard trap, or
user-controlled HTML injection remains.

### Phase 5 — Release operations and monitoring

1. Separate staging and production Firebase targets and require explicit
   production target confirmation.
2. Automate or gate database-rules deployment with review, emulator tests,
   backup/rollback instructions, and frontend compatibility checks.
3. Add privacy-minimal service health metrics and actionable error categories.
4. Maintain a release record tying source commit, Pages deployment, Firebase
   project, rules revision, and smoke-test result together.
5. Decide retention/deletion policy before adding classroom, public profile,
   chat, analytics, or other sensitive features.

**Exit criteria:** a failed release can be identified, contained, and rolled
back or forward-fixed without exposing private data or leaving users in an
undefined room state.

## Suggested order

Start with Phase 1, then Phase 2. Phase 3's backend decision is a prerequisite
for any competitive-play claim, but not for continuing to offer explicitly
casual play. Phases 4 and 5 should be release gates before a wider public
rollout.
