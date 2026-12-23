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
  onDisconnect,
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
const teamKeys = ['blue', 'red'];
const teamCapacity = 3;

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
let hostActionUnsubscribers = new Map();
let joiningRoom = false;
let pendingInviteCode = new URLSearchParams(window.location.search).get('room')?.toUpperCase() ?? null;

function showStatus(message, kind = '') {
  onlineStatus.textContent = message;
  onlineStatus.dataset.kind = kind;
}

function clearSavedRoomSession() {
  try {
    localStorage.removeItem(savedRoomKey);
  } catch (error) {
    showStatus('Could not clear the saved room session from browser storage.', 'error');
  }
}

clearSavedRoomSession();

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
  if (code === 'room-creation-denied') {
    return 'Firebase denied room creation. Check the room rules and guest sign-in, then try again.';
  }
  if (code === 'team-full') return 'That team filled up just now. Try joining again to get an open team.';
  if (code === 'room-full') return 'Both teams are full. This room cannot accept more players.';
  if (code.includes('permission-denied') || code.includes('PERMISSION_DENIED')) {
    return 'That room is full, expired, or the action is no longer allowed.';
  }
  if (code.includes('network')) return 'Network connection failed. Check your connection and try again.';
  return fallback;
}

function countTeamSeats(availability, team) {
  return [1, 2, 3].filter(slot => availability[team]?.[slot] === true).length;
}

function chooseDefaultTeam(availability) {
  const openTeams = teamKeys.filter(team => countTeamSeats(availability, team) < teamCapacity);
  if (!openTeams.length) {
    const error = new Error('Both teams are full.');
    error.code = 'room-full';
    throw error;
  }
  return openTeams.sort((first, second) =>
    countTeamSeats(availability, first) - countTeamSeats(availability, second)
    || (first === 'red' ? -1 : 1)
  )[0];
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

function membersPath(code, schemaVersion) {
  return `rooms/${code}/${schemaVersion >= 2 ? 'members' : 'players'}`;
}

function stopRoomListeners() {
  roomUnsubscribers.forEach(unsubscribe => unsubscribe());
  roomUnsubscribers = [];
  hostActionUnsubscribers.forEach(unsubscribe => unsubscribe());
  hostActionUnsubscribers.clear();
}

async function cancelDisconnectCleanup(cleanups = []) {
  await Promise.all(cleanups.map(cleanup => cleanup.cancel()));
}

async function scheduleDisconnectCleanup({ code, isHost, schemaVersion, seat }) {
  const cleanupRefs = isHost
    ? [ref(database, `hostStates/${code}`), ref(database, `rooms/${code}`)]
    : [
        ...(schemaVersion >= 2 ? [ref(database, `rooms/${code}/availability/${seat}`)] : []),
        ref(database, `${membersPath(code, schemaVersion)}/${seat}`)
      ];
  const cleanups = cleanupRefs.map(cleanupRef => onDisconnect(cleanupRef));
  const scheduled = [];
  try {
    for (const [index, cleanup] of cleanups.entries()) {
      try {
        await cleanup.remove();
      } catch (error) {
        throw Object.assign(new Error(`disconnect cleanup ${index} failed: ${error.message}`), {
          code: error.code
        });
      }
      scheduled.push(cleanup);
    }
    return cleanups;
  } catch (error) {
    await cancelDisconnectCleanup(scheduled);
    throw error;
  }
}

function clearRoom() {
  const activeRoom = room;
  stopRoomListeners();
  room = null;
  if (activeRoom?.disconnectCleanups?.length) {
    void cancelDisconnectCleanup(activeRoom.disconnectCleanups)
      .catch(error => showStatus(friendlyError(error, 'Could not cancel room disconnect cleanup.'), 'error'));
  }
  clearSavedRoomSession();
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
  const canEditDuration = room.isHost && ['lobby', 'finished'].includes(room.meta?.status);
  durationSelect.disabled = !canEditDuration;
  customDurationInput.disabled = !canEditDuration;

  const roster = $('room-roster');
  roster.replaceChildren();

  Object.entries(room.players ?? {})
    .sort(([, a], [, b]) => a.team - b.team || a.slot - b.slot)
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
  const bluePlayers = players.filter(player => player.team === 1);
  const redPlayers = players.filter(player => player.team === 2);
  const teamLimit = room.schemaVersion >= 2 ? teamCapacity : 1;
  const totalCapacity = teamLimit * teamKeys.length;
  const openSpots = totalCapacity - players.length;
  $('room-capacity-total').textContent = openSpots
    ? `${players.length}/${totalCapacity} players · ${openSpots} ${openSpots === 1 ? 'spot' : 'spots'} open`
    : `Room full · ${players.length}/${totalCapacity} players`;
  $('room-capacity-teams').textContent = `Blue ${bluePlayers.length}/${teamLimit} · Red ${redPlayers.length}/${teamLimit}`;
  const allReady = bluePlayers.length > 0 && redPlayers.length > 0 && players.every(player => player.ready);
  const inLobby = room.meta?.status === 'lobby';
  const finished = room.meta?.status === 'finished';
  const currentPlayer = room.players?.[currentUser?.uid];
  $('btn-ready').textContent = currentPlayer?.ready ? 'Ready ✓' : "I'm ready";
  $('btn-ready').hidden = !inLobby;
  $('btn-ready').disabled = !inLobby;
  $('btn-start-online').hidden = !room.isHost || (!inLobby && !finished);
  $('btn-start-online').textContent = finished ? 'Play again' : 'Start match';
  $('btn-start-online').disabled = !allReady;
  $('btn-return-match').hidden = inLobby;
  $('btn-change-team').hidden = room.schemaVersion < 2 || room.isHost || !inLobby;
  $('btn-leave-room').disabled = false;
  renderArenaRoster(players);

  if (room.meta?.status === 'playing') {
    $('lobby-guidance').textContent = 'The match is live. Return to it whenever you are ready.';
  } else if (room.meta?.status === 'finished') {
    $('lobby-guidance').textContent = room.isHost
      ? 'Match finished. Change the time if you like, then play again in this room.'
      : 'Match finished. Waiting for the host to start another game in this room.';
  } else if (!bluePlayers.length || !redPlayers.length) {
    $('lobby-guidance').textContent = 'Both teams need at least one player. Share the invite code to fill the other team.';
  } else if (allReady) {
    $('lobby-guidance').textContent = room.isHost
      ? 'Both teams are ready. You can start the match.'
      : 'Both teams are ready. Waiting for the host to start.';
  } else {
    $('lobby-guidance').textContent = 'Every player needs to be ready before the host can start.';
  }
}

function normalizePlayers(rawPlayers, schemaVersion) {
  const normalized = {};
  if (schemaVersion >= 2) {
    teamKeys.forEach((teamKey, teamIndex) => {
      Object.entries(rawPlayers?.[teamKey] ?? {}).forEach(([slot, player]) => {
        if (!player?.uid) return;
        normalized[player.uid] = {
          ...player,
          team: teamIndex + 1,
          teamKey,
          slot: Number(slot)
        };
      });
    });
    return normalized;
  }

  teamKeys.forEach((teamKey, teamIndex) => {
    const player = rawPlayers?.[teamKey];
    if (!player?.uid) return;
    normalized[player.uid] = {
      ...player,
      team: teamIndex + 1,
      teamKey,
      slot: 1
    };
  });
  return normalized;
}

function renderArenaRoster(players) {
  [1, 2].forEach(team => {
    const roster = $(`online-roster-${team}`);
    const members = players.filter(player => player.team === team);
    roster.hidden = !room;
    roster.replaceChildren();
    members.forEach(player => {
      const row = document.createElement('div');
      row.className = `online-team-member${player.uid === currentUser?.uid ? ' current-player' : ''}`;
      const name = document.createElement('span');
      name.textContent = player.displayName;
      const ready = document.createElement('span');
      ready.textContent = player.ready ? 'Ready' : 'Waiting';
      row.append(name, ready);
      roster.append(row);
    });
  });
}

function attachHostActionListener(players) {
  if (!room?.isHost) return;
  const activeUids = new Set(Object.keys(players).filter(uid => uid !== currentUser.uid));
  hostActionUnsubscribers.forEach((unsubscribe, uid) => {
    if (!activeUids.has(uid)) {
      unsubscribe();
      hostActionUnsubscribers.delete(uid);
    }
  });
  activeUids.forEach(uid => {
    if (hostActionUnsubscribers.has(uid)) return;
    const unsubscribe = onChildAdded(
      ref(database, roomPath(`actions/${uid}`)),
      snapshot => {
        void (async () => {
          const action = snapshot.val();
          await remove(snapshot.ref);
          if (room?.meta?.status !== 'playing') return;
          const accepted = window.TugOfWar.applyRemoteAnswer(uid, action.answer, action.questionId);
          if (!accepted) showStatus('An outdated answer was ignored.', 'error');
        })().catch(error => {
          showStatus(friendlyError(error, 'Could not process a player’s answer.'), 'error');
        });
      },
      error => showStatus(friendlyError(error, 'Could not receive player actions.'), 'error')
    );
    hostActionUnsubscribers.set(uid, unsubscribe);
  });
}

function listenToRoom() {
  const metaRef = ref(database, roomPath('meta'));
  const playersRef = ref(database, membersPath(room.code, room.schemaVersion));
  const matchRef = ref(database, roomPath('match'));

  roomUnsubscribers.push(onValue(metaRef, snapshot => {
    if (!snapshot.exists()) {
      showStatus('This room has closed or expired.', 'error');
      clearRoom();
      return;
    }
    room.meta = snapshot.val();
    renderRoster();
  }, error => showStatus(friendlyError(error, 'Could not read the room state.'), 'error')));

  roomUnsubscribers.push(onValue(playersRef, snapshot => {
    const previousPlayers = room.players;
    const nextPlayers = normalizePlayers(snapshot.val() ?? {}, room.schemaVersion);
    const departedPlayers = Object.keys(previousPlayers).filter(uid => !nextPlayers[uid]);
    room.players = nextPlayers;
    renderRoster();
    attachHostActionListener(room.players);
    if (room.isHost && room.meta?.status === 'playing') {
      departedPlayers.filter(uid => uid !== currentUser.uid).forEach(uid => {
        window.TugOfWar.removeOnlinePlayer(uid, Object.values(nextPlayers));
      });
    } else if (room.isHost && room.meta?.status === 'finished' && departedPlayers.length) {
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

async function persistMatch(snapshot, privateSnapshot) {
  if (!room?.isHost) return;
  try {
    await update(ref(database), {
      [roomPath('match')]: snapshot,
      [`hostStates/${room.code}`]: privateSnapshot
    });
  } catch (error) {
    showStatus(friendlyError(error, 'Could not publish the match state.'), 'error');
  }
}

async function sendAnswer({ answer, questionId }) {
  if (!room || room.isHost || room.meta?.status !== 'playing') {
    window.TugOfWar.clearPendingAnswer(currentUser?.uid);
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
    window.TugOfWar.clearPendingAnswer(currentUser?.uid);
    showStatus(friendlyError(error, 'Could not submit your answer.'), 'error');
  }
}

async function joinRoomSession(code, isHost, chosenTeam = null) {
  if (joiningRoom) return;
  joiningRoom = true;
  try {
    const metaSnapshot = await get(ref(database, `rooms/${code}/meta`));
    if (!metaSnapshot.exists()) throw new Error('Room no longer exists.');
    const meta = metaSnapshot.val();
    const schemaVersion = meta.schemaVersion ?? 1;
    if (meta.expiresAt <= Date.now()) throw new Error('This room has expired.');
    if (meta.status !== 'lobby' && !isHost) throw new Error('This match has already started.');

    let teamKey;
    let slot;
    let playerRef;
    let seat;
    if (schemaVersion >= 2) {
      if (meta.status !== 'lobby') throw new Error('This match has already started.');
      teamKey = isHost ? 'blue' : chosenTeam;
      if (!teamKeys.includes(teamKey)) throw new Error('Choose a team before joining.');
      const availabilitySnapshot = await get(ref(database, `rooms/${code}/availability/${teamKey}`));
      const occupied = availabilitySnapshot.val() ?? {};
      slot = [1, 2, 3].find(candidate => occupied[candidate] !== true);
      if (!slot) {
        const error = new Error('That team is full.');
        error.code = 'team-full';
        throw error;
      }
      seat = `${teamKey}/${slot}`;
      playerRef = ref(database, `${membersPath(code, schemaVersion)}/${seat}`);
      try {
        await set(playerRef, {
          uid: currentUser.uid,
          displayName: currentName,
          team: teamKey === 'blue' ? 1 : 2,
          ready: false,
          joinedAt: Date.now()
        });
      } catch (error) {
        const claimedSlot = await get(ref(database, `rooms/${code}/availability/${seat}`)).catch(() => null);
        if (claimedSlot?.val() === true) {
          const fullError = new Error('That team is full.');
          fullError.code = 'team-full';
          throw fullError;
        }
        throw error;
      }
      try {
        await set(ref(database, `rooms/${code}/availability/${seat}`), true);
      } catch (error) {
        await remove(playerRef);
        throw error;
      }
    } else {
      seat = isHost ? 'blue' : 'red';
      teamKey = seat;
      slot = 1;
      playerRef = ref(database, `rooms/${code}/players/${seat}`);
      const player = {
        uid: currentUser.uid,
        displayName: currentName,
        team: isHost ? 1 : 2,
        ready: false,
        joinedAt: Date.now()
      };
      try {
        await set(playerRef, player);
      } catch (joinError) {
        const previousSnapshot = await get(playerRef).catch(() => null);
        if (!previousSnapshot?.exists() || previousSnapshot.val().uid !== currentUser.uid) throw joinError;
        if (meta.status === 'lobby') {
          await set(playerRef, { ...previousSnapshot.val(), displayName: currentName, ready: false });
        }
      }
    }

    const isRoomHost = meta.hostUid === currentUser.uid;
    if (meta.status !== 'lobby' && !isRoomHost) {
      const currentPlayerSnapshot = await get(playerRef);
      if (!currentPlayerSnapshot.exists()) throw new Error('This match has already started.');
    }

    let disconnectCleanups;
    try {
      disconnectCleanups = await scheduleDisconnectCleanup({
        code,
        isHost: isRoomHost,
        schemaVersion,
        seat
      });
    } catch (error) {
      if (isRoomHost) {
        await remove(ref(database, `hostStates/${code}`));
        await remove(ref(database, `rooms/${code}`));
      } else {
        if (schemaVersion >= 2 && meta.status === 'lobby') {
          await remove(ref(database, `rooms/${code}/availability/${seat}`));
        }
        await remove(playerRef);
      }
      throw error;
    }

    stopRoomListeners();
    room = {
      code,
      meta,
      players: {},
      schemaVersion,
      isHost: isRoomHost,
      team: teamKey === 'blue' ? 1 : 2,
      teamKey,
      slot,
      seat,
      disconnectCleanups,
      startedLocally: false
    };
    $('room-code-display').textContent = code;
    $('room-code-input').value = code;
    $('team-choice-panel').hidden = true;
    $('btn-join-room').textContent = 'Check room';
    $('room-panel').hidden = false;
    $('room-actions').hidden = true;
    $('account-form').hidden = true;
    $('btn-lobby').hidden = false;
    showHome();

    window.TugOfWar.setOnlineContext({
      team: room.team,
      playerId: currentUser.uid,
      isHost: room.isHost,
      players: Object.values(normalizePlayers((await get(ref(database, membersPath(code, schemaVersion)))).val() ?? {}, schemaVersion)),
      sendAnswer,
      onStateChange: persistMatch,
      onDurationChange: setRoomDuration
    });
    listenToRoom();
    const successMessage = room.isHost
      ? 'Room created. Share the code with up to five players.'
      : 'You joined the room.';
    showStatus(successMessage, 'success');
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
        schemaVersion: 2,
        status: 'lobby',
        createdAt: now,
        expiresAt: now + roomLifetimeMs,
        duration: 60
      });
    } catch (error) {
      if (error?.code === 'PERMISSION_DENIED' || error?.code === 'permission-denied') {
        const existingRoom = await get(ref(database, `rooms/${code}/meta`));
        if (existingRoom.exists()) continue;
        throw Object.assign(new Error('Room creation was rejected by Firebase rules.'), {
          code: 'room-creation-denied'
        });
      }
      throw error;
    }
    await joinRoomSession(code, true, 'blue');
    return;
  }
  throw new Error('Could not reserve a unique four-digit room code. Please try again.');
}

async function joinRoom(teamChoice = null, autoAssign = true) {
  if (!currentUser || !currentName) {
    showStatus('Continue as a guest before joining a room.', 'error');
    return;
  }
  const code = $('room-code-input').value.trim().toUpperCase();
  if (!roomCodePattern.test(code)) {
    showStatus('Enter a valid four-digit room code.', 'error');
    return;
  }
  if (teamChoice) {
    await joinRoomSession(code, false, teamChoice);
    return;
  }
  const metaSnapshot = await get(ref(database, `rooms/${code}/meta`));
  if (!metaSnapshot.exists()) throw new Error('Room no longer exists.');
  const meta = metaSnapshot.val();
  if ((meta.schemaVersion ?? 1) < 2) {
    await joinRoomSession(code, false);
    return;
  }
  if (meta.status !== 'lobby') throw new Error('This match has already started.');
  const getAvailability = async () => {
    const snapshot = await get(ref(database, `rooms/${code}/availability`));
    return snapshot.val() ?? {};
  };
  let availability = await getAvailability();
  const defaultTeam = chooseDefaultTeam(availability);
  if (autoAssign) {
    try {
      await joinRoomSession(code, false, defaultTeam);
    } catch (error) {
      if (error?.code !== 'team-full') throw error;
      availability = await getAvailability();
      const retryTeam = chooseDefaultTeam(availability);
      await joinRoomSession(code, false, retryTeam);
    }
    return;
  }
  const select = $('join-team-select');
  [...select.options].forEach(option => {
    const team = option.value;
    const count = countTeamSeats(availability, team);
    option.disabled = count >= teamCapacity;
    option.textContent = `${team === 'blue' ? 'Blue' : 'Red'} · ${count}/${teamCapacity}`;
  });
  select.value = defaultTeam;
  $('team-choice-panel').hidden = false;
  $('btn-join-room').textContent = 'Check another code';
  showStatus('Choose a team with an open place.', 'success');
}

async function toggleReady() {
  if (!room || room.meta.status !== 'lobby') return;
  const currentPlayer = room.players[currentUser.uid];
  try {
    await update(ref(database, `${membersPath(room.code, room.schemaVersion)}/${room.seat}`), {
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
  if (!players.some(player => player.team === 1) || !players.some(player => player.team === 2)
    || players.some(player => !player.ready)) {
    showStatus('Both teams must have a ready player, and every joined player must be ready.', 'error');
    return;
  }
  room.startedLocally = true;
  try {
    if (room.meta.status === 'finished') {
      await Promise.all([
        remove(ref(database, roomPath('match'))),
        remove(ref(database, `hostStates/${room.code}`))
      ]);
    }
    await update(ref(database, roomPath('meta')), { status: 'playing' });
    room.meta.status = 'playing';
    renderRoster();
    hideHome();
    window.TugOfWar.startOnlineMatch(players, room.meta.duration ?? 60);
  } catch (error) {
    room.startedLocally = false;
    showStatus(friendlyError(error, 'Could not start the match.'), 'error');
  }
}

async function setRoomDuration(duration) {
  if (!room?.isHost || !['lobby', 'playing', 'finished'].includes(room.meta.status)) {
    throw new Error('Only the host can change the match time.');
  }
  await update(ref(database, roomPath('meta')), { duration });
  room.meta.duration = duration;
  renderRoster();
  showStatus('Online match time updated.', 'success');
}

function updateRoomDuration(duration) {
  if (!room?.isHost || !['lobby', 'finished'].includes(room.meta.status)) return;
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
    await cancelDisconnectCleanup(activeRoom.disconnectCleanups);
    activeRoom.disconnectCleanups = [];
    if (activeRoom.isHost) {
      if (activeRoom.meta.status === 'playing') {
        await update(ref(database, `rooms/${activeRoom.code}/meta`), { status: 'finished' });
      }
      await remove(ref(database, `hostStates/${activeRoom.code}`));
      await remove(roomRef);
    } else {
      if (activeRoom.schemaVersion >= 2 && activeRoom.meta.status === 'lobby') {
        await remove(ref(database, `rooms/${activeRoom.code}/availability/${activeRoom.seat}`));
      }
      await remove(ref(database, `${membersPath(activeRoom.code, activeRoom.schemaVersion)}/${activeRoom.seat}`));
    }
    clearRoom();
    showStatus('You left the room.', 'success');
  } catch (error) {
    showStatus(friendlyError(error, 'Could not leave the room.'), 'error');
  }
}

async function changeTeam() {
  if (!room || room.schemaVersion < 2 || room.isHost || room.meta.status !== 'lobby') return;
  const activeRoom = room;
  try {
    await cancelDisconnectCleanup(activeRoom.disconnectCleanups);
    activeRoom.disconnectCleanups = [];
    await remove(ref(database, `rooms/${activeRoom.code}/availability/${activeRoom.seat}`));
    await remove(ref(database, `${membersPath(activeRoom.code, activeRoom.schemaVersion)}/${activeRoom.seat}`));
    const code = activeRoom.code;
    clearRoom();
    $('room-code-input').value = code;
    showStatus('Choose another team with an open place.');
    await joinRoom(null, false);
  } catch (error) {
    showStatus(friendlyError(error, 'Could not change teams.'), 'error');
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
    showStatus('A player left the finished match. The room has been closed.', 'success');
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
  await joinRoom(null, true);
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
$('btn-confirm-team').addEventListener('click', () => {
  joinRoom($('join-team-select').value)
    .catch(error => showStatus(friendlyError(error, 'Could not join that team.'), 'error'));
});
$('btn-ready').addEventListener('click', toggleReady);
$('btn-start-online').addEventListener('click', startOnlineMatch);
$('btn-copy-invite').addEventListener('click', copyInviteLink);
$('btn-share-game').addEventListener('click', shareGame);
$('online-duration').addEventListener('change', chooseRoomDuration);
$('online-custom-minutes').addEventListener('change', saveCustomRoomDuration);
$('btn-leave-room').addEventListener('click', leaveRoom);
$('btn-change-team').addEventListener('click', changeTeam);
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
