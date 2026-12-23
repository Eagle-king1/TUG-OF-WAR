import { expect, test } from '@playwright/test';

async function enterGuestRoom(page, name) {
  await page.goto('./');
  await expect(page.locator('#display-name')).toHaveValue(/^Player \d{4}$/);
  await page.locator('#display-name').fill(name);
  await page.locator('#btn-guest-account').click();
  await expect(page.locator('#room-actions')).toBeVisible({ timeout: 10_000 });
}

async function joinAutomaticallyAssignedTeam(page, roomCode, expectedTeam) {
  const playerName = `Player ${nameSequence++}`;
  await enterGuestRoom(page, playerName);
  await page.locator('#room-code-input').fill(roomCode);
  await page.locator('#btn-join-room').click();
  await expect(page.locator('#room-panel')).toBeVisible();
  await expect(page.locator('#team-choice-panel')).toBeHidden();
  await expect(page.locator('#room-roster .room-player').filter({ hasText: `${expectedTeam} · ${playerName}` })).toBeVisible();
}

async function answerCurrentQuestion(page, team) {
  const question = await page.locator(`#q-${team}`).innerText();
  const [, left, operator, right] = question.match(/^(\d+)\s+([+\-−×÷])\s+(\d+)\s*=\s*\?$/) ?? [];
  expect(left, `Unrecognized question: ${question}`).toBeTruthy();

  const a = Number(left);
  const b = Number(right);
  const answer = {
    '+': () => a + b,
    '-': () => a - b,
    '−': () => a - b,
    '×': () => a * b,
    '÷': () => a / b
  }[operator]();
  const pad = page.locator(`.keypad[data-team="${team}"]`);
  for (const digit of String(answer)) await pad.locator(`[data-key="${digit}"]`).click();
  await pad.locator('[data-key="submit"]').click();
}

let nameSequence = 1;

test('@online a multi-member room synchronizes player-owned answers and host settings', async ({ browser }) => {
  test.skip(process.env.FIREBASE_EMULATOR_TEST !== 'true', 'Run with npm run test:online to use Firebase emulators.');
  test.setTimeout(60_000);

  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const teammateTwoContext = await browser.newContext();
  const teammateThreeContext = await browser.newContext();
  const redTwoContext = await browser.newContext();
  const redThreeContext = await browser.newContext();
  const visitorContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  const teammateTwo = await teammateTwoContext.newPage();
  const redTwo = await redTwoContext.newPage();
  const redThree = await redThreeContext.newPage();
  const visitor = await visitorContext.newPage();

  try {
    await enterGuestRoom(host, 'Host Player');
    await host.locator('#btn-edit-name').click();
    await expect(host.locator('#display-name')).toHaveValue('Host Player');
    await host.locator('#display-name').fill('Host Maker');
    await host.locator('#btn-guest-account').click();
    await expect(host.locator('#room-actions')).toBeVisible();
    await host.reload();
    await expect(host.locator('#display-name')).toHaveValue('Host Maker', { timeout: 10_000 });
    await host.locator('#btn-create-room').click();
    await expect(host.locator('#room-code-display')).toHaveText(/^\d{4}$/);
    await expect(host.locator('#room-capacity-total')).toHaveText('1/6 players · 5 spots open');
    await expect(host.locator('#room-capacity-teams')).toHaveText('Blue 1/3 · Red 0/3');
    const roomCode = await host.locator('#room-code-display').innerText();
    await host.locator('#online-duration').selectOption('custom');
    await host.locator('#online-custom-minutes').fill('3');
    await host.locator('#online-custom-minutes').press('Tab');
    await expect(host.locator('#online-status')).toContainText('match time updated');

    await joinAutomaticallyAssignedTeam(guest, roomCode, 'Red');
    await joinAutomaticallyAssignedTeam(teammateTwo, roomCode, 'Red');
    const teammateThree = await teammateThreeContext.newPage();
    await joinAutomaticallyAssignedTeam(teammateThree, roomCode, 'Blue');
    await expect(guest.locator('#online-duration')).toHaveValue('custom');
    await expect(guest.locator('#online-custom-minutes')).toHaveValue('3');
    await expect(host.locator('#room-roster .room-player')).toHaveCount(4);
    await expect(guest.locator('#room-roster .room-player')).toHaveCount(4);
    await expect(host.locator('#room-capacity-total')).toHaveText('4/6 players · 2 spots open');
    await expect(host.locator('#room-capacity-teams')).toHaveText('Blue 2/3 · Red 2/3');
    await expect(guest.locator('#room-capacity-total')).toHaveText('4/6 players · 2 spots open');
    await expect(host.locator('#online-roster-1 .online-team-member')).toHaveCount(2);
    await expect(guest.locator('#btn-change-team')).toBeVisible();

    await guest.locator('#btn-change-team').click();
    await expect(guest.locator('#team-choice-panel')).toBeVisible();
    await expect(guest.locator('#join-team-select option[value="blue"]')).toBeEnabled();
    await expect(guest.locator('#join-team-select option[value="red"]')).toBeEnabled();
    await guest.locator('#join-team-select').selectOption('blue');
    await guest.locator('#btn-confirm-team').click();
    await expect(host.locator('#room-capacity-teams')).toHaveText('Blue 3/3 · Red 1/3');

    await guest.locator('#btn-change-team').click();
    await expect(guest.locator('#team-choice-panel')).toBeVisible();
    await guest.locator('#join-team-select').selectOption('red');
    await guest.locator('#btn-confirm-team').click();
    await expect(host.locator('#room-capacity-teams')).toHaveText('Blue 2/3 · Red 2/3');

    const racingPlayers = [
      { page: redTwo, name: `Player ${nameSequence++}` },
      { page: redThree, name: `Player ${nameSequence++}` }
    ];
    await Promise.all(racingPlayers.map(async ({ page, name }) => {
      await enterGuestRoom(page, name);
      await page.locator('#room-code-input').fill(roomCode);
    }));
    await Promise.all(racingPlayers.map(({ page }) => page.locator('#btn-join-room').click()));
    await Promise.all(racingPlayers.map(({ page }) => expect(page.locator('#room-panel')).toBeVisible()));
    const assignedTeams = await Promise.all(racingPlayers.map(async ({ name }) => {
      const row = host.locator('#room-roster .room-player').filter({ hasText: name });
      await expect(row).toBeVisible();
      return (await row.innerText()).split(' · ')[0];
    }));
    expect(assignedTeams.sort()).toEqual(['Blue', 'Red']);
    await expect(host.locator('#room-roster .room-player')).toHaveCount(6);
    await expect(host.locator('#room-capacity-total')).toHaveText('Room full · 6/6 players');
    await expect(host.locator('#room-capacity-teams')).toHaveText('Blue 3/3 · Red 3/3');

    await enterGuestRoom(visitor, `Visitor ${nameSequence++}`);
    await visitor.locator('#room-code-input').fill(roomCode);
    await visitor.locator('#btn-join-room').click();
    await expect(visitor.locator('#team-choice-panel')).toBeHidden();
    await expect(visitor.locator('#online-status')).toContainText('Both teams are full');

    await host.locator('#btn-ready').click();
    await guest.locator('#btn-ready').click();
    await teammateTwo.locator('#btn-ready').click();
    await redTwo.locator('#btn-ready').click();
    await redThree.locator('#btn-ready').click();
    await expect(host.locator('#btn-start-online')).toBeDisabled();
    await teammateThree.locator('#btn-ready').click();
    await expect(host.locator('#btn-start-online')).toBeEnabled();
    await host.locator('#btn-start-online').click();

    await expect(host.locator('#home-modal')).toHaveClass(/hidden/, { timeout: 8000 });
    await expect(guest.locator('#home-modal')).toHaveClass(/hidden/, { timeout: 8000 });
    await expect(host.locator('#countdown-overlay')).toHaveClass(/hidden/, { timeout: 8000 });
    await expect(guest.locator('#countdown-overlay')).toHaveClass(/hidden/, { timeout: 8000 });
    await expect(host.locator('#timer-text')).toHaveText('03:00');
    await expect(guest.locator('#timer-text')).toHaveText('03:00');
    await host.evaluate(() => history.back());
    await expect(host.locator('#pause-modal')).toBeVisible();
    await expect(host.locator('#pause-mode-note')).toContainText('continues');
    await host.locator('#btn-resume-match').click();
    await expect(host.locator('#pause-modal')).toHaveClass(/hidden/);
    await expect(host.locator('.keypad[data-team="1"]')).toBeVisible();
    await expect(host.locator('.keypad[data-team="2"]')).toBeHidden();
    await expect(guest.locator('.keypad[data-team="1"]')).toBeHidden();
    await expect(guest.locator('.keypad[data-team="2"]')).toBeVisible();
    await expect(teammateTwo.locator('.keypad[data-team="1"]')).toBeHidden();
    await expect(teammateTwo.locator('.keypad[data-team="2"]')).toBeVisible();
    await expect(teammateThree.locator('.keypad[data-team="1"]')).toBeVisible();
    await expect(guest.locator('#btn-settings')).toBeDisabled();

    await answerCurrentQuestion(teammateTwo, 2);
    await expect(host.locator('#score-2')).toHaveText('10', { timeout: 5000 });
    await expect(guest.locator('#score-2')).toHaveText('10', { timeout: 5000 });
    await answerCurrentQuestion(teammateThree, 1);
    await expect(host.locator('#score-1')).toHaveText('10', { timeout: 5000 });
    await expect(guest.locator('#score-1')).toHaveText('10', { timeout: 5000 });

    await answerCurrentQuestion(guest, 2);
    await expect(host.locator('#score-2')).toHaveText('20', { timeout: 5000 });
    await expect(guest.locator('#score-2')).toHaveText('20', { timeout: 5000 });
    await answerCurrentQuestion(host, 1);
    await expect(host.locator('#score-1')).toHaveText('20', { timeout: 5000 });

    await host.locator('#btn-settings').click();
    await host.locator('#time-chips [data-time="120"]').click();
    await host.locator('#btn-apply-live-timer').click();
    await expect(host.locator('#timer-text')).toHaveText('02:00');
    await expect(guest.locator('#timer-text')).toHaveText('02:00', { timeout: 5000 });
    await expect(host.locator('#score-1')).toHaveText('20');
    await expect(host.locator('#score-2')).toHaveText('20');
    await expect(guest.locator('#score-1')).toHaveText('20');
    await expect(guest.locator('#score-2')).toHaveText('20');

    for (let attempt = 0; attempt < 8; attempt++) {
      if (!(await host.locator('#win-modal').evaluate(element => element.classList.contains('hidden')))) break;
      await answerCurrentQuestion(host, 1);
      await host.waitForTimeout(400);
    }
    await expect(host.locator('#win-modal')).not.toHaveClass(/hidden/, { timeout: 5000 });
    await expect(guest.locator('#win-modal')).not.toHaveClass(/hidden/, { timeout: 5000 });
    await guest.setViewportSize({ width: 320, height: 812 });
    const returnButtonFits = await guest.locator('#btn-win-setup').evaluate(button => {
      const rect = button.getBoundingClientRect();
      const modal = button.closest('.modal').getBoundingClientRect();
      return rect.left >= modal.left && rect.right <= modal.right
        && button.clientWidth > 200 && button.scrollWidth <= button.clientWidth;
    });
    expect(returnButtonFits).toBe(true);

    await host.locator('#btn-win-setup').click();
    await expect(host.locator('#home-modal')).not.toHaveClass(/hidden/);
    await expect(host.locator('#online-duration')).toBeEnabled();
    await expect(host.locator('#btn-start-online')).toHaveText('Play again');
    await host.locator('#online-duration').selectOption('60');
    await expect(host.locator('#online-status')).toContainText('match time updated');
    await host.locator('#online-duration').selectOption('120');
    await expect(host.locator('#online-status')).toContainText('match time updated');
    await host.locator('#btn-start-online').click();
    await expect(host.locator('#home-modal')).toHaveClass(/hidden/, { timeout: 8000 });
    await expect(guest.locator('#win-modal')).toHaveClass(/hidden/, { timeout: 8000 });
    await expect(guest.locator('#home-modal')).toHaveClass(/hidden/, { timeout: 8000 });
    await expect(host.locator('#timer-text')).toHaveText('02:00');
    await expect(guest.locator('#timer-text')).toHaveText('02:00');
    await expect(host.locator('#score-1')).toHaveText('0');
    await expect(guest.locator('#score-1')).toHaveText('0');

    await guest.locator('#btn-lobby').click();
    await expect(guest.locator('#home-modal')).not.toHaveClass(/hidden/);
    await expect(guest.locator('#btn-leave-room')).toBeEnabled();
    const leaveButtonFits = await guest.locator('#btn-leave-room').evaluate(button => {
      const rect = button.getBoundingClientRect();
      const modal = document.querySelector('.online-home').getBoundingClientRect();
      return rect.left >= modal.left && rect.right <= modal.right
        && button.scrollWidth <= button.clientWidth;
    });
    expect(leaveButtonFits).toBe(true);
    await guest.locator('#btn-leave-room').click();
    await expect(guest.locator('#room-panel')).toBeHidden();
    await expect(guest.locator('#online-status')).toContainText('left the room');
    await expect(host.locator('#room-panel')).toBeVisible();
    await expect(host.locator('#room-roster .room-player')).toHaveCount(5);
    await expect(host.locator('#room-capacity-total')).toHaveText('5/6 players · 1 spot open');
  } finally {
    await hostContext.close();
    await guestContext.close();
    await teammateTwoContext.close();
    await teammateThreeContext.close();
    await redTwoContext.close();
    await redThreeContext.close();
    await visitorContext.close();
  }
});

test('@online a guest reload leaves the room and clears the saved room session', async ({ browser }) => {
  test.skip(process.env.FIREBASE_EMULATOR_TEST !== 'true', 'Run with npm run test:online to use Firebase emulators.');
  test.setTimeout(45_000);

  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  try {
    await enterGuestRoom(host, 'Reload Host');
    await host.locator('#btn-create-room').click();
    await expect(host.locator('#room-panel')).toBeVisible();
    const roomCode = await host.locator('#room-code-display').innerText();
    await joinAutomaticallyAssignedTeam(guest, roomCode, 'Red');
    await expect(host.locator('#room-roster .room-player')).toHaveCount(2);

    await guest.reload();
    await expect(guest.locator('#room-panel')).toBeHidden();
    await expect(guest.locator('#room-actions')).toBeVisible({ timeout: 10_000 });
    await expect(host.locator('#room-roster .room-player')).toHaveCount(1, { timeout: 10_000 });
    await expect(host.locator('#room-capacity-teams')).toHaveText('Blue 1/3 · Red 0/3');
    expect(await guest.evaluate(() => localStorage.getItem('tug-of-war-room'))).toBeNull();
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});

test('@online a host reload closes the active room for all players', async ({ browser }) => {
  test.skip(process.env.FIREBASE_EMULATOR_TEST !== 'true', 'Run with npm run test:online to use Firebase emulators.');
  test.setTimeout(45_000);

  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  try {
    await enterGuestRoom(host, 'Reload Host');
    await host.locator('#btn-create-room').click();
    await expect(host.locator('#room-panel')).toBeVisible();
    const roomCode = await host.locator('#room-code-display').innerText();
    await joinAutomaticallyAssignedTeam(guest, roomCode, 'Red');
    await host.locator('#btn-ready').click();
    await guest.locator('#btn-ready').click();
    await expect(host.locator('#btn-start-online')).toBeEnabled();
    await host.locator('#btn-start-online').click();
    await expect(host.locator('#timer-text')).toBeVisible();

    await host.reload();
    await expect(host.locator('#room-panel')).toBeHidden();
    await expect(host.locator('#room-actions')).toBeVisible({ timeout: 10_000 });
    await expect(guest.locator('#room-panel')).toBeHidden({ timeout: 15_000 });
    await expect(guest.locator('#online-status')).toContainText('closed or expired');
    expect(await host.evaluate(() => localStorage.getItem('tug-of-war-room'))).toBeNull();
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});
