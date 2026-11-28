# Tug of War: Math Arena

A two-team arithmetic game that currently runs locally in the browser. The production entry point is `index.html`; `ai_studio_code.html` remains as a compatibility redirect.

## Run locally

```sh
npm ci
npm run dev
```

Other useful commands:

```sh
npm test       # Playwright browser tests; install Chromium first if needed
npm run build  # Production build into dist/
npm run preview
```

## Free static hosting

The GitHub Actions workflow in `.github/workflows/deploy-pages.yml` tests, builds, and deploys `dist/` to GitHub Pages when changes are pushed to `main`.

Before the first deployment, the repository owner must open **Settings → Pages → Build and deployment**, select **GitHub Actions**, and save. The site then appears at the GitHub Pages URL shown in that settings page.

## Firebase build configuration

The build can receive Firebase web app configuration through GitHub repository **Settings → Secrets and variables → Actions → New repository secret**. Add these names exactly:

Required for Firebase Authentication and Realtime Database:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_DATABASE_URL`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`

Optional unless Firebase Storage is added:

- `VITE_FIREBASE_STORAGE_BUCKET`

The workflow passes these values into Vite at build time. The config is not committed to source. Values embedded in a public web app—including the Firebase web API key—are visible to visitors; they are identifiers/configuration, not authorization secrets. Protect user data with Firebase Authentication and restrictive Realtime Database Security Rules. Never put a Firebase service-account private key or database secret in client configuration or in these client-config secrets.

Firebase initialization and online multiplayer are not implemented yet; adding these secrets alone does not enable accounts or multiplayer. The current app remains playable locally without Firebase configuration.

## Project plan

See [master-plan.md](./master-plan.md) for sprint scope, security and failure-mode checks, and release gates.
