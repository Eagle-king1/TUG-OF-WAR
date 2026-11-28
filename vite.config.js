import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const requiredFirebaseKeys = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_DATABASE_URL',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_FIREBASE_MESSAGING_SENDER_ID'
];
const missingFirebaseKeys = requiredFirebaseKeys.filter(key => !process.env[key]);
const firebaseConfigProvided = missingFirebaseKeys.length !== requiredFirebaseKeys.length;
const firebaseEmulatorTest = process.env.FIREBASE_EMULATOR_TEST === 'true';

if (process.env.CI === 'true' && !firebaseConfigProvided && !firebaseEmulatorTest) {
  throw new Error(`Missing Firebase build configuration: ${missingFirebaseKeys.join(', ')}`);
}

if (!firebaseEmulatorTest && firebaseConfigProvided && missingFirebaseKeys.length > 0) {
  throw new Error(`Incomplete Firebase build configuration. Missing: ${missingFirebaseKeys.join(', ')}`);
}

if (!firebaseEmulatorTest && firebaseConfigProvided) {
  let databaseUrl;
  try {
    databaseUrl = new URL(process.env.VITE_FIREBASE_DATABASE_URL);
  } catch {
    throw new Error('VITE_FIREBASE_DATABASE_URL must be a Firebase Realtime Database instance URL.');
  }
  const validDatabaseHost = databaseUrl.hostname.endsWith('.firebaseio.com')
    || databaseUrl.hostname.endsWith('.firebasedatabase.app');
  if (databaseUrl.protocol !== 'https:' || !validDatabaseHost) {
    throw new Error('VITE_FIREBASE_DATABASE_URL must be the full HTTPS URL of a Firebase Realtime Database instance.');
  }
}

const firebaseConfig = firebaseEmulatorTest
  ? {
      apiKey: 'demo-api-key',
      authDomain: 'localhost',
      databaseURL: 'https://demo-tug-of-war-default-rtdb.firebaseio.com',
      projectId: 'demo-tug-of-war',
      appId: 'demo-app-id',
      messagingSenderId: '1234567890',
      useEmulators: true
    }
  : firebaseConfigProvided
    ? {
      apiKey: process.env.VITE_FIREBASE_API_KEY,
      authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
      databaseURL: process.env.VITE_FIREBASE_DATABASE_URL,
      projectId: process.env.VITE_FIREBASE_PROJECT_ID,
      appId: process.env.VITE_FIREBASE_APP_ID,
      messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      ...(process.env.VITE_FIREBASE_STORAGE_BUCKET
        ? { storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET }
        : {})
      }
    : null;

const serializedFirebaseConfig = JSON.stringify(firebaseConfig).replaceAll('<', '\\u003c');

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'inject-firebase-client-config',
      transformIndexHtml(html) {
        return html.replace(
          '<!-- FIREBASE_CONFIG -->',
          `<script>window.__TUG_OF_WAR_FIREBASE_CONFIG__ = ${serializedFirebaseConfig};</script>`
        );
      }
    }
  ],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        game: resolve(__dirname, 'ai_studio_code.html')
      }
    }
  }
});
