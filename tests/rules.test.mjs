import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from '@firebase/rules-unit-testing';
import { get, ref, remove, set, update } from 'firebase/database';

const projectId = 'demo-tug-of-war';
let environment;

before(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    database: {
      host: '127.0.0.1',
      port: 9000,
      rules: await readFile(new URL('../database.rules.json', import.meta.url), 'utf8')
    }
  });
});

beforeEach(async () => environment.clearDatabase());
after(async () => environment?.cleanup());

test('profiles are private to their authenticated owner', async () => {
  const alice = environment.authenticatedContext('alice').database();
  const bob = environment.authenticatedContext('bob').database();
  const profile = { displayName: 'Alice', updatedAt: Date.now() };

  await assertSucceeds(set(ref(alice, 'profiles/alice'), profile));
  await assertFails(get(ref(bob, 'profiles/alice')));
  await assertFails(update(ref(bob, 'profiles/alice'), { displayName: 'Changed' }));
  await assertFails(set(ref(alice, 'profiles/alice'), { displayName: '', updatedAt: Date.now() }));
});

test('room codes grant access only after a seat is claimed, and a room holds two players', async () => {
  const host = environment.authenticatedContext('host').database();
  const guest = environment.authenticatedContext('guest').database();
  const stranger = environment.authenticatedContext('stranger').database();
  const code = '1234';
  const now = Date.now();

  await assertFails(set(ref(host, 'rooms/ABCD/meta'), {
    hostUid: 'host',
    status: 'lobby',
    createdAt: now,
    expiresAt: now + 60_000,
    duration: 60
  }));
  await assertSucceeds(set(ref(host, `rooms/${code}/meta`), {
    hostUid: 'host',
    status: 'lobby',
    createdAt: now,
    expiresAt: now + 60_000,
    duration: 60
  }));
  await assertSucceeds(set(ref(host, `rooms/${code}/players/blue`), {
    uid: 'host',
    displayName: 'Host',
    team: 1,
    ready: false,
    joinedAt: now
  }));
  await assertSucceeds(set(ref(guest, `rooms/${code}/players/red`), {
    uid: 'guest',
    displayName: 'Guest',
    team: 2,
    ready: false,
    joinedAt: now
  }));
  await assertFails(set(ref(stranger, `rooms/${code}/players/red`), {
    uid: 'stranger',
    displayName: 'Stranger',
    team: 2,
    ready: false,
    joinedAt: now
  }));
  await assertSucceeds(get(ref(guest, `rooms/${code}`)));
  await assertFails(get(ref(stranger, `rooms/${code}`)));

  await assertFails(update(ref(host, `rooms/${code}/meta`), { status: 'playing' }));
  await assertSucceeds(update(ref(host, `rooms/${code}/players/blue`), { ready: true }));
  await assertSucceeds(update(ref(guest, `rooms/${code}/players/red`), { ready: true }));
  await assertSucceeds(update(ref(host, `rooms/${code}/meta`), { duration: 120 }));
  await assertFails(update(ref(guest, `rooms/${code}/meta`), { duration: 180 }));
  await assertFails(update(ref(host, `rooms/${code}/meta`), { duration: 10_801 }));
  await assertSucceeds(update(ref(host, `rooms/${code}/meta`), { status: 'playing' }));
  await assertSucceeds(update(ref(host, `rooms/${code}/meta`), { duration: 0 }));
  await assertFails(update(ref(guest, `rooms/${code}/meta`), { duration: 120 }));
  await assertSucceeds(update(ref(host, `rooms/${code}/meta`), { duration: 120 }));
  await assertFails(set(ref(guest, `rooms/${code}/match`), { status: 'finished' }));
});

test('only the room host can publish match state or remove player actions', async () => {
  const host = environment.authenticatedContext('host').database();
  const guest = environment.authenticatedContext('guest').database();
  const code = '5678';
  const now = Date.now();
  const room = `rooms/${code}`;

  await assertSucceeds(set(ref(host, `${room}/meta`), {
    hostUid: 'host',
    status: 'lobby',
    createdAt: now,
    expiresAt: now + 60_000,
    duration: 60
  }));
  await assertSucceeds(set(ref(host, `${room}/players/blue`), {
    uid: 'host',
    displayName: 'Host',
    team: 1,
    ready: true,
    joinedAt: now
  }));
  await assertSucceeds(set(ref(guest, `${room}/players/red`), {
    uid: 'guest',
    displayName: 'Guest',
    team: 2,
    ready: true,
    joinedAt: now
  }));
  await assertSucceeds(update(ref(host, `${room}/meta`), { duration: 120 }));
  await assertSucceeds(update(ref(host, `${room}/meta`), { status: 'playing' }));

  const match = {
    status: 'countdown',
    ops: ['+', '-'],
    diff: 'medium',
    duration: 120,
    timeLeft: 120,
    deadline: 0,
    ropePos: 0,
    winner: -1,
    reason: '',
    teams: {
      1: { name: 'Host', score: 0, streak: 0, bestStreak: 0, attempts: 0, correct: 0, question: { id: 'q1', text: '1 + 1 = ?' } },
      2: { name: 'Guest', score: 0, streak: 0, bestStreak: 0, attempts: 0, correct: 0, question: { id: 'q2', text: '2 + 2 = ?' } }
    }
  };
  await assertSucceeds(set(ref(host, `${room}/match`), match));
  await assertFails(update(ref(guest, `${room}/match`), { ropePos: 4 }));
  const hostState = structuredClone(match);
  hostState.teams[1].question.answer = 2;
  hostState.teams[2].question.answer = 4;
  await assertSucceeds(set(ref(host, `hostStates/${code}`), hostState));
  await assertSucceeds(get(ref(host, `hostStates/${code}`)));
  await assertFails(get(ref(guest, `hostStates/${code}`)));
  await assertFails(update(ref(guest, `hostStates/${code}`), { ropePos: 4 }));
  await assertSucceeds(set(ref(guest, `${room}/actions/guest/action-1`), {
    answer: 2,
    questionId: 'q2',
    createdAt: now
  }));
  await assertFails(set(ref(guest, `${room}/actions/guest/action-stale`), {
    answer: 2,
    questionId: 'old-question',
    createdAt: now
  }));
  await assertFails(set(ref(guest, `${room}/actions/host/action-2`), {
    answer: 2,
    questionId: 'q1',
    createdAt: now
  }));
  await assertSucceeds(remove(ref(host, `${room}/actions/guest/action-1`)));
  await assertFails(remove(ref(host, `${room}/players/red`)));
  await assertSucceeds(remove(ref(guest, `${room}/players/red`)));
  await assertSucceeds(update(ref(host, `${room}/meta`), { status: 'finished' }));
  await assertSucceeds(remove(ref(host, `hostStates/${code}`)));
  await assertSucceeds(remove(ref(host, room)));
});
