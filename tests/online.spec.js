import { expect, test } from '@playwright/test';

async function enterGuestRoom(page, name) {
  await page.goto('./');
  await expect(page.locator('#display-name')).toHaveValue(/^Player \d{4}$/);
  await page.locator('#display-name').fill(name);
  await page.locator('#btn-guest-account').click();
  await expect(page.locator('#room-actions')).toBeVisible({ timeout: 10_000 });
}

async function joinSelectedTeam(page, roomCode, team) {
  await enterGuestRoom(page, `Player ${nameSequence++}`);
  await page.locator('#room-code-input').fill(roomCode);
  await page.locator('#btn-join-room').click();
  await expect(page.locator('#team-choice-panel')).toBeVisible();
  await page.locator('#join-team-select').selectOption(team);
  await page.locator('#btn-confirm-team').click();
  await expect(page.locator('#room-panel')).toBeVisible();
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
  const visitorContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  const teammateTwo = await teammateTwoContext.newPage();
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

    await joinSelectedTeam(teammateTwo, roomCode, 'blue');
    const teammateThree = await teammateThreeContext.newPage();
    await joinSelectedTeam(teammateThree, roomCode, 'blue');
    await joinSelectedTeam(guest, roomCode, 'red');
    await expect(guest.locator('#online-duration')).toHaveValue('custom');
    await expect(guest.locator('#online-custom-minutes')).toHaveValue('3');
    await expect(host.locator('#room-roster .room-player')).toHaveCount(4);
    await expect(guest.locator('#room-roster .room-player')).toHaveCount(4);
    await expect(host.locator('#room-capacity-total')).toHaveText('4/6 players · 2 spots open');
    await expect(host.locator('#room-capacity-teams')).toHaveText('Blue 3/3 · Red 1/3');
    await expect(guest.locator('#room-capacity-total')).toHaveText('4/6 players · 2 spots open');
    await expect(host.locator('#online-roster-1 .online-team-member')).toHaveCount(3);
    await expect(guest.locator('#btn-change-team')).toBeVisible();

    await enterGuestRoom(visitor, `Visitor ${nameSequence++}`);
    await visitor.locator('#room-code-input').fill(roomCode);
    await visitor.locator('#btn-join-room').click();
    await expect(visitor.locator('#team-choice-panel')).toBeVisible();
    await expect(visitor.locator('#join-team-select option[value="blue"]')).toBeDisabled();
    await expect(visitor.locator('#join-team-select option[value="red"]')).toBeEnabled();

    await guest.locator('#btn-change-team').click();
    await expect(guest.locator('#team-choice-panel')).toBeVisible();
    await expect(guest.locator('#join-team-select option[value="blue"]')).toBeDisabled();
    await expect(guest.locator('#join-team-select option[value="red"]')).toBeEnabled();
    await guest.locator('#btn-confirm-team').click();
    await expect(host.locator('#room-roster .room-player')).toHaveCount(4);

    await host.locator('#btn-ready').click();
    await guest.locator('#btn-ready').click();
    await teammateTwo.locator('#btn-ready').click();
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
    await expect(teammateTwo.locator('.keypad[data-team="1"]')).toBeVisible();
    await expect(teammateTwo.locator('.keypad[data-team="2"]')).toBeHidden();
    await expect(teammateThree.locator('.keypad[data-team="1"]')).toBeVisible();
    await expect(guest.locator('#btn-settings')).toBeDisabled();

    await answerCurrentQuestion(teammateTwo, 1);
    await expect(host.locator('#score-1')).toHaveText('10', { timeout: 5000 });
    await expect(guest.locator('#score-1')).toHaveText('10', { timeout: 5000 });
    await answerCurrentQuestion(teammateThree, 1);
    await expect(host.locator('#score-1')).toHaveText('20', { timeout: 5000 });
    await expect(guest.locator('#score-1')).toHaveText('20', { timeout: 5000 });

    await answerCurrentQuestion(guest, 2);
    await expect(host.locator('#score-2')).toHaveText('10', { timeout: 5000 });
    await expect(guest.locator('#score-2')).toHaveText('10', { timeout: 5000 });
    await answerCurrentQuestion(host, 1);
    await expect(host.locator('#score-1')).toHaveText('30', { timeout: 5000 });

    await host.locator('#btn-settings').click();
    await host.locator('#time-chips [data-time="120"]').click();
    await host.locator('#btn-apply-live-timer').click();
    await expect(host.locator('#timer-text')).toHaveText('02:00');
    await expect(guest.locator('#timer-text')).toHaveText('02:00', { timeout: 5000 });
    await expect(host.locator('#score-1')).toHaveText('30');
    await expect(host.locator('#score-2')).toHaveText('10');
    await expect(guest.locator('#score-1')).toHaveText('30');
    await expect(guest.locator('#score-2')).toHaveText('10');

    await host.reload();
    await expect(host.locator('#online-status')).not.toHaveText('', { timeout: 10_000 });
    await expect(host.locator('#home-modal')).toHaveClass(/hidden/, { timeout: 10_000 });
    await expect(host.locator('#timer-text')).toHaveText('02:00');
    await expect(host.locator('#score-1')).toHaveText('30');
    await expect(host.locator('#score-2')).toHaveText('10');
    await answerCurrentQuestion(host, 1);
    await expect(host.locator('#score-1')).toHaveText('40', { timeout: 5000 });
    await expect(guest.locator('#score-1')).toHaveText('40', { timeout: 5000 });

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
    await expect(host.locator('#room-capacity-total')).toHaveText('3/6 players · 3 spots open');
    await expect(host.locator('#btn-start-online')).toBeDisabled();
  } finally {
    await hostContext.close();
    await guestContext.close();
    await teammateTwoContext.close();
    await teammateThreeContext.close();
    await visitorContext.close();
  }
});
