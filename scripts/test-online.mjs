import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const firebaseCli = fileURLToPath(new URL('../node_modules/firebase-tools/lib/bin/firebase.js', import.meta.url));
const command = 'npm run test:online:e2e && npm run test:rules';
const emulator = spawn(
  process.execPath,
  [firebaseCli, 'emulators:exec', '--project', 'demo-tug-of-war', '--only', 'auth,database', command],
  {
    stdio: 'inherit',
    env: { ...process.env, FIREBASE_EMULATOR_TEST: 'true' }
  }
);

emulator.on('error', error => {
  console.error('Could not start the Firebase Emulator Suite:', error.message);
  process.exitCode = 1;
});
emulator.on('close', code => {
  process.exitCode = code ?? 1;
});
