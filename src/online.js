import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  onAuthStateChanged,
  signInAnonymously
} from 'firebase/auth';
import {
  connectDatabaseEmulator,
  get,
  getDatabase,
  onChildAdded,
  onValue,
  push,
  ref,
  remove,
  set,
  update
} from 'firebase/database';

const $ = id => document.getElementById(id);
const homeModal = $('home-modal');
const setupModal = $('setup-modal');
const onlineStatus = $('online-status');
const config = window.__TUG_OF_WAR_FIREBASE_CONFIG__;
const roomCodePattern = /^\d{4}$/;
const roomLifetimeMs = 3 * 60 * 60 * 1000;
const savedRoomKey = 'tug-of-war-room';

function makeDefaultDisplayName() {
  const randomValue = new Uint16Array(1);
  window.crypto.getRandomValues(randomValue);
  return `Player ${String(randomValue[0] % 10_000).padStart(4, '0')}`;
}

if (!$('display-name').value) $('display-name').value = makeDefaultDisplayName();

let auth = null;
let database = null;
let currentUser = null;
let currentName = '';
let room = null;
let roomUnsubscribers = [];
let guestActionUnsubscribe = null;
let joiningRoom = false;
let pendingInviteCode = new URLSearchParams(window.location.search).get('room')?.toUpperCase() ?? null;

function showStatus(message, kind = '') {
  onlineStatus.textContent = message;
  onlineStatus.dataset.kind = kind;
}

function readSavedRoom() {
  const value = localStorage.getItem(savedRoomKey);
  if (!value) return null;
  try {
    const savedRoom = JSON.parse(value);
    return roomCodePattern.test(savedRoom.code) && ['blue', 'red'].includes(savedRoom.seat)
      ? savedRoom
      : null;
  } catch {
    return null;
  }
}

function showHome() {
  homeModal.classList.remove('hidden');
}

function hideHome() {
  homeModal.classList.add('hidden');
}

function showRoomActions(visible) {
  $('account-form').hidden = visible;
  $('room-actions').hidden = !visible;
}

function friendlyError(error, fallback) {
  const code = error?.code ?? '';
  if (code.includes('permission-denied') || code.includes('PERMISSION_DENIED')) {
    return 'That room is full, expired, or the action is no longer allowed.';
  }
  if (code.includes('network')) return 'Network connection failed. Check your connection and try again.';
  return fallback;
}

function makeRoomCode() {
  const value = new Uint32Array(1);
  const limit = 4_294_960_000;
  do {
    window.crypto.getRandomValues(value);
  } while (value[0] >= limit);
  return String(value[0] % 10_000).padStart(4, '0');
}

function roomPath(child = '') {
  return `rooms/${room.code}${child ? `/${child}` : ''}`;
}

function stopRoomListeners() {
  roomUnsubscribers.forEach(unsubscribe => unsubscribe());
  roomUnsubscribers = [];
  guestActionUnsubscribe?.();
  guestActionUnsubscribe = null;
}

function clearRoom() {
  const closedCode = room?.code;
  stopRoomListeners();
  room = null;
  if (closedCode) {
    const savedRoom = readSavedRoom();
    if (savedRoom?.code === closedCode) localStorage.removeItem(savedRoomKey);
  }
  $('room-panel').hidden = true;
  $('room-actions').hidden = !currentUser || !currentName;
  $('btn-lobby').hidden = true;
  $('btn-return-match').hidden = true;
  window.TugOfWar.exitOnlineRoom();
  showHome();
}

function renderRoster() {
  if (!room) return;
  const duration = room.meta?.duration ?? 60;
  const durationSelect = $('online-duration');
  const isCustomDuration = duration !== 0 && duration !== 60 && duration !== 120;
  if (document.activeElement !== durationSelect) {
    durationSelect.value = isCustomDuration ? 'custom' : String(duration);
  }
  const customDurationInput = $('online-custom-minutes');
  customDurationInput.hidden = !isCustomDuration && durationSelect.value !== 'custom';
  if (document.activeElement !== customDurationInput && isCustomDuration) {
    customDurationInput.value = String(duration / 60);
  }
  const canEditDuration = room.isHost && room.meta?.status === 'lobby';
  durationSelect.disabled = !canEditDuration;
  customDurationInput.disabled = !canEditDuration;

  const roster = $('room-roster');
  roster.replaceChildren();

  Object.entries(room.players ?? {})
    .sort(([, a], [, b]) => a.team - b.team)
    .forEach(([uid, player]) => {
      const row = document.createElement('div');
      row.className = 'room-player';
      const name = document.createElement('span');
      name.textContent = `${player.team === 1 ? 'Blue' : 'Red'} · ${player.displayName}`;
      const readiness = document.createElement('small');
      readiness.textContent = player.ready ? 'Ready' : 'Not ready';
      row.append(name, readiness);
      roster.append(row);
    });

  const players = Object.values(room.players ?? {});
  const allReady = players.length === 2 && players.every(player => player.ready);
  const inLobby = room.meta?.status === 'lobby';
  const currentPlayer = room.players?.[room.seat];
  $('btn-ready').textContent = currentPlayer?.ready ? 'Ready ✓' : "I'm ready";
  $('btn-ready').disabled = !inLobby;
  $('btn-start-online').hidden = !room.isHost || !inLobby;
  $('btn-start-online').disabled = !allReady;
  $('btn-return-match').hidden = inLobby;
  $('btn-leave-room').disabled = false;

  if (room.meta?.status === 'playing') {
    $('lobby-guidance').textContent = 'The match is live. Return to it whenever you are ready.';
  } else if (room.meta?.status === 'finished') {
    $('lobby-guidance').textContent = 'This match has ended. Leave the room to start a new one.';
  } else if (players.length < 2) {
    $('lobby-guidance').textContent = 'Share the invite code; one more player can join.';
  } else if (allReady) {
    $('lobby-guidance').textContent = room.isHost
      ? 'Both players are ready. You can start the match.'
      : 'Both players are ready. Waiting for the host to start.';
  } else {
    $('lobby-guidance').textContent = 'Both players need to be ready before the host can start.';
  }
}

function attachHostActionListener(players) {
  if (!room?.isHost) return;
  const guestUid = Object.values(players).find(player => player.uid !== currentUser.uid)?.uid;
  if (guestUid === room.actionListenerUid) return;
  guestActionUnsubscribe?.();
  room.actionListenerUid = guestUid;
  if (!guestUid) return;

  guestActionUnsubscribe = onChildAdded(
    ref(database, roomPath(`actions/${guestUid}`)),
    snapshot => {
      void (async () => {
        const action = snapshot.val();
        await remove(snapshot.ref);
        if (room?.meta?.status !== 'playing') return;
        const accepted = window.TugOfWar.applyRemoteAnswer(action.answer, action.questionId);
        if (!accepted) showStatus('An outdated answer was ignored.', 'error');
      })().catch(error => {
        showStatus(friendlyError(error, 'Could not process the other player’s answer.'), 'error');
      });
    },
    error => showStatus(friendlyError(error, 'Could not receive player actions.'), 'error')
  );
}

function listenToRoom() {
  const metaRef = ref(database, roomPath('meta'));
  const playersRef = ref(database, roomPath('players'));
  const matchRef = ref(database, roomPath('match'));

  roomUnsubscribers.push(onValue(metaRef, snapshot => {
    if (!snapshot.exists()) {
      showStatus('This room has closed or expired.', 'error');
      clearRoom();
      return;
    }
    room.meta = snapshot.val();
    renderRoster();
    void restoreHostMatchIfNeeded();
  }, error => showStatus(friendlyError(error, 'Could not read the room state.'), 'error')));

  roomUnsubscribers.push(onValue(playersRef, snapshot => {
    const previousPlayers = room.players;
    const nextPlayers = snapshot.val() ?? {};
    const guestLeftMatch = room.isHost && ['playing', 'finished'].includes(room.meta?.status)
      && previousPlayers.red && !nextPlayers.red;
    room.players = nextPlayers;
    renderRoster();
    attachHostActionListener(room.players);
    if (guestLeftMatch) {
      void closeRoomAfterGuestLeaves();
    }
  }, error => showStatus(friendlyError(error, 'Could not read the room roster.'), 'error')));

  roomUnsubscribers.push(onValue(matchRef, snapshot => {
    if (!snapshot.exists()) return;
    const match = snapshot.val();
    if (room.isHost) {
      if (match.status === 'finished' && room.meta?.status === 'playing') {
        update(ref(database, roomPath('meta')), { status: 'finished' })
          .then(() => { room.meta.status = 'finished'; renderRoster(); })
          .catch(error => showStatus(friendlyError(error, 'Could not close the finished match.'), 'error'));
      }
      return;
    }
    if (match.status === 'countdown' || match.status === 'playing') hideHome();
    window.TugOfWar.applyOnlineSnapshot(match);
  }, error => showStatus(friendlyError(error, 'Could not synchronize the match.'), 'error')));
}

async function restoreHostMatchIfNeeded() {
  if (!room?.isHost || room.startedLocally || room.restoreStarted || room.meta?.status === 'lobby') return;
  room.restoreStarted = true;
  try {
    const snapshot = await get(ref(database, `hostStates/${room.code}`));
    if (!snapshot.exists()) {
      showStatus('The host match state could not be restored. Leave this room and create a new one.', 'error');
      return;
    }
    window.TugOfWar.restoreOnlineHostSnapshot(snapshot.val());
  } catch (error) {
    showStatus(friendlyError(error, 'Could not restore the host match state.'), 'error');
  }
}

async function persistMatch(snapshot, privateSnapshot) {
  if (!room?.isHost) return;
  try {
    await Promise.all([
      set(ref(database, roomPath('match')), snapshot),
      set(ref(database, `hostStates/${room.code}`), privateSnapshot)
    ]);
  } catch (error) {
    showStatus(friendlyError(error, 'Could not publish the match state.'), 'error');
  }
}

async function sendAnswer({ answer, questionId }) {
  if (!room || room.isHost || room.meta?.status !== 'playing') {
    window.TugOfWar.clearPendingAnswer(2);
    showStatus('The room is not accepting answers right now.', 'error');
    return;
  }
  try {
    await push(ref(database, roomPath(`actions/${currentUser.uid}`)), {
      answer,
      questionId,
      createdAt: Date.now()
    });
  } catch (error) {
    window.TugOfWar.clearPendingAnswer(2);
    showStatus(friendlyError(error, 'Could not submit your answer.'), 'error');
  }
}

async function joinRoomSession(code, isHost, isRestore = false) {
  if (joiningRoom) return;
  joiningRoom = true;
  const seat = isHost ? 'blue' : 'red';
  const playerRef = ref(database, `rooms/${code}/players/${seat}`);
  const player = {
    uid: currentUser.uid,
    displayName: currentName,
    team: isHost ? 1 : 2,
    ready: false,
    joinedAt: Date.now()
  };

  try {
    try {
      await set(playerRef, player);
    } catch (joinError) {
      const previousSnapshot = await get(playerRef).catch(() => null);
      if (!previousSnapshot?.exists() || previousSnapshot.val().uid !== currentUser.uid) throw joinError;
      const existingMeta = await get(ref(database, `rooms/${code}/meta`));
      if (existingMeta.val()?.status === 'lobby') {
        await set(playerRef, {
          ...previousSnapshot.val(),
          displayName: currentName,
          ready: false
        });
      }
    }

    const metaSnapshot = await get(ref(database, `rooms/${code}/meta`));
    if (!metaSnapshot.exists()) throw new Error('Room no longer exists.');
    const meta = metaSnapshot.val();
    if (meta.expiresAt <= Date.now()) throw new Error('This room has expired.');
    if (meta.status !== 'lobby' && !isHost) {
      const currentPlayerSnapshot = await get(playerRef);
      if (!currentPlayerSnapshot.exists()) throw new Error('This match has already started.');
    }

    stopRoomListeners();
    room = {
      code,
      meta,
      players: {},
      isHost: meta.hostUid === currentUser.uid,
      team: meta.hostUid === currentUser.uid ? 1 : 2,
      seat: meta.hostUid === currentUser.uid ? 'blue' : 'red',
      startedLocally: false,
      restoreStarted: false
    };
    localStorage.setItem(savedRoomKey, JSON.stringify({ code, seat: room.seat }));
    $('room-code-display').textContent = code;
    $('room-code-input').value = code;
    $('room-panel').hidden = false;
    $('room-actions').hidden = true;
    $('account-form').hidden = true;
    $('btn-lobby').hidden = false;
    showHome();

    window.TugOfWar.setOnlineContext({
      team: room.team,
      isHost: room.isHost,
      sendAnswer,
      onStateChange: persistMatch,
      onDurationChange: setRoomDuration
    });
    listenToRoom();
    showStatus(isRestore ? 'Previous room restored.' : room.isHost ? 'Room created. Share the code with one player.' : 'You joined the room.', 'success');
    history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
  } finally {
    joiningRoom = false;
  }
}

async function createRoom() {
  if (!currentUser || !currentName) {
    showStatus('Continue as a guest before creating a room.', 'error');
    return;
  }
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = makeRoomCode();
    const now = Date.now();
    try {
      await set(ref(database, `rooms/${code}/meta`), {
        hostUid: currentUser.uid,
        status: 'lobby',
        createdAt: now,
        expiresAt: now + roomLifetimeMs,
        duration: 60
      });
    } catch (error) {
      if (error?.code === 'PERMISSION_DENIED' || error?.code === 'permission-denied') continue;
      throw error;
    }
    await joinRoomSession(code, true);
    return;
  }
  throw new Error('Could not reserve a unique four-digit room code. Please try again.');
}

async function joinRoom() {
  if (!currentUser || !currentName) {
    showStatus('Continue as a guest before joining a room.', 'error');
    return;
  }
  const code = $('room-code-input').value.trim().toUpperCase();
  if (!roomCodePattern.test(code)) {
    showStatus('Enter a valid four-digit room code.', 'error');
    return;
  }
  await joinRoomSession(code, false);
}

async function toggleReady() {
  if (!room || room.meta.status !== 'lobby') return;
  const currentPlayer = room.players[room.seat];
  try {
    await update(ref(database, roomPath(`players/${room.seat}`)), {
      ready: !currentPlayer?.ready
    });
    showStatus('Your readiness was updated.', 'success');
  } catch (error) {
    showStatus(friendlyError(error, 'Could not update readiness.'), 'error');
  }
}

async function startOnlineMatch() {
  if (!room?.isHost) return;
  const players = Object.values(room.players ?? {});
  if (!room.players.blue || !room.players.red || players.some(player => !player.ready)) {
    showStatus('Wait until both players are ready.', 'error');
    return;
  }
  const blueName = room.players.blue.displayName;
  const redName = room.players.red.displayName;
  room.startedLocally = true;
  try {
    await update(ref(database, roomPath('meta')), { status: 'playing' });
    room.meta.status = 'playing';
    renderRoster();
    hideHome();
    window.TugOfWar.startOnlineMatch(blueName, redName, room.meta.duration ?? 60);
  } catch (error) {
    room.startedLocally = false;
    showStatus(friendlyError(error, 'Could not start the match.'), 'error');
  }
}

async function setRoomDuration(duration) {
  if (!room?.isHost || !['lobby', 'playing'].includes(room.meta.status)) {
    throw new Error('Only the host can change the match time.');
  }
  await update(ref(database, roomPath('meta')), { duration });
  room.meta.duration = duration;
  renderRoster();
  showStatus('Online match time updated.', 'success');
}

function updateRoomDuration(duration) {
  if (!room?.isHost || room.meta.status !== 'lobby') return;
  void setRoomDuration(duration).catch(error => {
    showStatus(friendlyError(error, 'Could not update the match time.'), 'error');
  });
}

function chooseRoomDuration() {
  const selected = $('online-duration').value;
  if (selected === 'custom') {
    $('online-custom-minutes').hidden = false;
    const minutes = $('online-custom-minutes').valueAsNumber;
    if (Number.isInteger(minutes) && minutes >= 1 && minutes <= 180) {
      void updateRoomDuration(minutes * 60);
    }
    return;
  }
  $('online-custom-minutes').hidden = true;
  void updateRoomDuration(Number(selected));
}

function saveCustomRoomDuration() {
  const input = $('online-custom-minutes');
  const minutes = input.valueAsNumber;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) {
    input.reportValidity();
    return;
  }
  void updateRoomDuration(minutes * 60);
}

async function shareGame() {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  const shareData = {
    title: 'Tug of War: Math Arena',
    text: 'Play Tug of War: Math Arena with me!',
    url: url.toString()
  };
  try {
    if (navigator.share) {
      await navigator.share(shareData);
    } else {
      await navigator.clipboard.writeText(shareData.url);
      showStatus('Game link copied. Share it with a friend.', 'success');
    }
  } catch (error) {
    if (error?.name === 'AbortError') return;
    showStatus('Could not share automatically. Copy the game URL from your browser address bar.', 'error');
  }
}

async function leaveRoom() {
  if (!room) return;
  const activeRoom = room;
  const roomRef = ref(database, `rooms/${activeRoom.code}`);
  try {
    if (activeRoom.isHost) {
      if (activeRoom.meta.status === 'playing') {
        await update(ref(database, `rooms/${activeRoom.code}/meta`), { status: 'finished' });
      }
      await remove(ref(database, `hostStates/${activeRoom.code}`));
      await remove(roomRef);
    } else {
      await remove(ref(database, `rooms/${activeRoom.code}/players/${activeRoom.seat}`));
    }
    clearRoom();
    showStatus('You left the room.', 'success');
  } catch (error) {
    showStatus(friendlyError(error, 'Could not leave the room.'), 'error');
  }
}

async function closeRoomAfterGuestLeaves() {
  if (!room?.isHost || !['playing', 'finished'].includes(room.meta.status) || room.closing) return;
  const activeRoom = room;
  activeRoom.closing = true;
  const code = activeRoom.code;
  try {
    if (activeRoom.meta.status === 'playing') {
      try {
        await update(ref(database, `rooms/${code}/meta`), { status: 'finished' });
      } catch (error) {
        const latestMeta = await get(ref(database, `rooms/${code}/meta`));
        if (latestMeta.val()?.status !== 'finished') throw error;
      }
    }
    await remove(ref(database, `hostStates/${code}`));
    await remove(ref(database, `rooms/${code}`));
    if (room === activeRoom) clearRoom();
    showStatus('The other player left. The room has been closed.', 'success');
  } catch (error) {
    activeRoom.closing = false;
    showStatus(friendlyError(error, 'Could not close the room after the other player left.'), 'error');
  }
}

async function saveGuestProfile() {
  const displayName = $('display-name').value.trim();
  if (!displayName || displayName.length > 24) {
    showStatus('Choose a display name between 1 and 24 characters.', 'error');
    return;
  }
  try {
    currentUser = auth.currentUser ?? (await signInAnonymously(auth)).user;
    await set(ref(database, `profiles/${currentUser.uid}`), {
      displayName,
      updatedAt: Date.now()
    });
    currentName = displayName;
    showRoomActions(true);
    $('btn-guest-account').textContent = 'Continue as guest';
    showStatus(`Welcome, ${displayName}. You are signed in as a guest on this browser.`, 'success');
    await joinInviteIfPresent();
  } catch (error) {
    showStatus(friendlyError(error, 'Could not create your guest account.'), 'error');
  }
}

async function joinInviteIfPresent() {
  if (!pendingInviteCode || !currentUser || !currentName) return;
  const code = pendingInviteCode;
  pendingInviteCode = null;
  $('room-code-input').value = code;
  await joinRoom();
}

async function restoreSavedRoomIfPresent() {
  if (room || pendingInviteCode) return;
  const savedRoom = readSavedRoom();
  if (!savedRoom) return;
  showStatus('Restoring your previous room.');
  try {
    await joinRoomSession(savedRoom.code, savedRoom.seat === 'blue', true);
  } catch (error) {
    showStatus(friendlyError(error, 'Could not restore your previous room.'), 'error');
  }
}

async function copyInviteLink() {
  if (!room) return;
  const invite = new URL(window.location.href);
  invite.searchParams.set('room', room.code);
  try {
    await navigator.clipboard.writeText(invite.toString());
    showStatus('Invite link copied. Send it to one player.', 'success');
  } catch (error) {
    showStatus('Copy is unavailable here. Share the room code shown above instead.', 'error');
  }
}

$('btn-play-local').addEventListener('click', () => {
  window.TugOfWar.setLocalMode();
  $('setup-mode-note').textContent = 'Two players share this device and take turns on their team keypads.';
  hideHome();
  setupModal.classList.remove('hidden');
});
$('btn-play-computer').addEventListener('click', () => {
  window.TugOfWar.setComputerMode();
  hideHome();
  setupModal.classList.remove('hidden');
});
$('btn-guest-account').addEventListener('click', saveGuestProfile);
$('btn-edit-name').addEventListener('click', () => {
  $('display-name').value = currentName;
  $('btn-guest-account').textContent = 'Save display name';
  showRoomActions(false);
  $('account-form').hidden = false;
  $('display-name').focus();
});
$('btn-create-room').addEventListener('click', () => {
  createRoom().catch(error => showStatus(friendlyError(error, 'Could not create a room.'), 'error'));
});
$('btn-join-room').addEventListener('click', () => {
  joinRoom().catch(error => showStatus(friendlyError(error, 'Could not join that room.'), 'error'));
});
$('btn-ready').addEventListener('click', toggleReady);
$('btn-start-online').addEventListener('click', startOnlineMatch);
$('btn-copy-invite').addEventListener('click', copyInviteLink);
$('btn-share-game').addEventListener('click', shareGame);
$('online-duration').addEventListener('change', chooseRoomDuration);
$('online-custom-minutes').addEventListener('change', saveCustomRoomDuration);
$('btn-leave-room').addEventListener('click', leaveRoom);
$('btn-lobby').addEventListener('click', showHome);
$('btn-return-match').addEventListener('click', hideHome);

if (!config) {
  $('btn-guest-account').disabled = true;
  $('btn-guest-account').textContent = 'Online play unavailable';
  showStatus('Online play is not configured in this build. You can still play locally.', 'error');
} else {
  const app = initializeApp(config);
  auth = getAuth(app);
  database = getDatabase(app);

  if (config.useEmulators) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectDatabaseEmulator(database, '127.0.0.1', 9000);
  }

  onAuthStateChanged(auth, async user => {
    currentUser = user;
    if (!user) {
      currentName = '';
      $('display-name').value ||= makeDefaultDisplayName();
      showRoomActions(false);
      return;
    }
    try {
      const profile = await get(ref(database, `profiles/${user.uid}`));
      currentName = profile.exists() ? profile.val().displayName : '';
      if (currentName) {
        $('display-name').value = currentName;
        showRoomActions(true);
        showStatus(`Welcome back, ${currentName}.`, 'success');
        await joinInviteIfPresent();
        await restoreSavedRoomIfPresent();
      } else {
        $('display-name').value ||= makeDefaultDisplayName();
        $('btn-guest-account').textContent = 'Continue as guest';
        showRoomActions(false);
        showStatus('Your display name is ready. Edit it if you like, then continue.');
      }
    } catch (error) {
      showStatus(friendlyError(error, 'Could not load your guest profile.'), 'error');
    }
  }, error => showStatus(friendlyError(error, 'Could not restore your guest session.'), 'error'));
}
