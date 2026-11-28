# Project Notes

## Hosting and Online Multiplayer

The app can be hosted as a public static website and upgraded into an account-based online multiplayer game.

### Recommended stack

- **Hosting:** Vercel or Netlify
- **Accounts:** Supabase Auth
- **Realtime multiplayer:** Supabase Realtime
- **Database:** Supabase PostgreSQL
- **Server-side validation:** Supabase Edge Functions or PostgreSQL functions

Supabase is the best fit initially because it combines authentication, PostgreSQL, storage, realtime subscriptions, and server-side functions without requiring a separately managed backend server.

### Suggested account features

- Email/password registration
- Google or Microsoft sign-in
- Guest play for quick matches
- Display name and avatar
- Match history
- Accuracy, correct answers, and best-streak statistics
- Optional class, school, organization, or teacher codes
- Optional parent or teacher role in a later classroom edition

Passwords and authentication secrets must remain in the authentication provider. The browser should only receive public profile information and authorized session state.

### Suggested multiplayer flow

1. A player creates a match.
2. The server generates a short room code.
3. A second player joins using the code or room link.
4. Both players receive the same server-generated or server-selected question.
5. Players submit answers through a server function.
6. The server validates the answer and owns the score, streak, rope position, and winner state.
7. The official state is broadcast to connected players with Supabase Realtime.
8. Disconnected players can reconnect or resume while the room remains active.
9. At match completion, the result is saved to match history.

### Minimum database tables

```text
profiles
- id
- display_name
- avatar
- created_at

matches
- id
- short_code
- status
- settings
- rope_position
- expires_at
- winner_id

match_players
- match_id
- player_id
- team
- score
- streak
- correct_answers
- attempts
- ready
```

### Server-authoritative gameplay

The browser should send actions such as:

- `submitAnswer`
- `setReady`
- `leaveMatch`
- `acceptRematch`

The browser should not send final results such as “award 20 points,” “move the rope six spaces,” or “declare a winner.” The server must verify both the answer and match state. Otherwise, browser code or network requests could be modified to cheat or desynchronize the game.

### Multiplayer requirements

- Identical questions for both players
- Server-generated or server-selected questions
- Answer validation on the server
- Presence and connection status
- Temporary disconnect handling
- Room expiration and cleanup
- Ready-state synchronization
- Rematch handling
- Match history and accuracy reporting
- Preventing invalid submissions and repeated submissions
- Server-side authorization with database row-level security

### Hosting alternatives

- **GitHub Pages:** Simple public static hosting, but no backend or protected environment variables.
- **Netlify:** Static hosting with serverless functions and easy environment configuration.
- **Vercel:** Static hosting with serverless functions and preview deployments.
- **Supabase:** Accounts, database, realtime communication, and server functions.
- **Firebase:** Alternative managed backend with authentication and Firestore.
- **Cloudflare Durable Objects:** Strong fit for low-latency authoritative multiplayer, but more implementation complexity.
- **Socket.IO on Railway or Render:** Flexible custom realtime backend, with more server and security work.

### Recommended implementation phases

1. Add a proper static build entry and deployment configuration.
2. Add Supabase configuration.
3. Implement account creation and sign-in.
4. Create profile and match database tables.
5. Add private room creation and room-code joining.
6. Move question generation and answer validation to server functions.
7. Broadcast official match state through Supabase Realtime.
8. Add reconnection, ready states, and rematches.
9. Add match history and accuracy statistics.
10. Deploy to Vercel or Netlify.
11. Test the same room on two separate devices.
12. Add random matchmaking only after private multiplayer is stable.

### Feature scope

#### MVP

- Email account creation
- Private room codes
- Two-player multiplayer
- Server validation
- Reconnection
- Match history
- Basic online status
- Rematches

#### Classroom edition

- Teacher accounts
- Class codes
- Student profiles
- Assigned matches
- Difficulty presets
- Leaderboards
- Match reports
- Restricted public communication

#### Public edition

- Random matchmaking
- Ratings or ranks
- Friend system
- Daily challenges
- Spectator mode
- Anti-cheat and rate limiting
- Moderation and reporting

### Estimated implementation effort

A private-room MVP is roughly **1–3 focused development days**, depending on the final UI and testing depth:

- Supabase setup: 1–2 hours
- Authentication and profiles: 2–4 hours
- Room creation and joining: 4–8 hours
- Server-authoritative gameplay: 6–10 hours
- Realtime and reconnection: 4–8 hours
- Responsive UI adjustments: 2–4 hours
- End-to-end testing: 4–8 hours

## Current App Observations

- The app is currently a single static HTML document with inline CSS and JavaScript.
- The game logic is fully client-side and therefore cannot be trusted for online competitive play.
- The existing local game state includes rope position, team scores, streaks, attempts, correct answers, questions, timers, and cooldown state.
- The visual layout is already responsive for wide screens and compact portrait layouts.
- Multi-touch keypad handling is implemented using `pointerdown`, which is suitable for smartboards and simultaneous team input.
- Audio is generated with the Web Audio API and can be toggled.
- Setup supports operations, difficulty, match duration, and team names.
- Countdown, knockout, timed victory, tie, confetti, and rematch flows are present.
- The app has no package dependencies and can remain entirely static for local or basic public hosting.
- A proper application entry point is currently provided by `index.html`.
- `npm run dev` serves the app on port 5173 and can be stopped cleanly.
- The production version should use a small build step or framework for environment variables, routing, authentication components, and server functions.
- Questions should be moved to the server for online matches, rather than generated independently in each browser.
- Match rules should be centrally validated to prevent conflicting browser states.
- Public room codes should expire and be cleaned up to avoid accumulating stale matches.
- Websocket or realtime reconnection behavior should be tested on mobile and classroom network connections.
- Accessibility improvements are recommended, including:
  - Visible keyboard focus states
  - ARIA labels for icon controls
  - Reduced-motion support
  - High-contrast mode
  - Screen-reader announcements for timer changes and answer feedback
- Loading, network-error, disconnect, and reconnect states should be visually explicit.
- Account data and match history should have clear privacy and retention policies before public launch.
