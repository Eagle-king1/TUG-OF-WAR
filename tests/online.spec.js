import { expect, test } from '@playwright/test';

async function enterGuestRoom(page, name) {
  await page.goto('./');
  await page.locator('#display-name').fill(name);
  await page.locator('#btn-guest-account').click();
  await expect(page.locator('#room-actions')).toBeVisible({ timeout: 10_000 });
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

test('@online two guest accounts join a private room and synchronize answers', async ({ browser }) => {
  test.skip(process.env.FIREBASE_EMULATOR_TEST !== 'true', 'Run with npm run test:online to use Firebase emulators.');

  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();

  try {
    await enterGuestRoom(host, 'Host Player');
    await host.locator('#btn-create-room').click();
    await expect(host.locator('#room-code-display')).toHaveText(/^\d{4}$/);
    const roomCode = await host.locator('#room-code-display').innerText();
    await host.locator('#online-duration').selectOption('custom');
    await host.locator('#online-custom-minutes').fill('3');
    await host.locator('#online-custom-minutes').press('Tab');
    await expect(host.locator('#online-status')).toContainText('match time updated');

    await enterGuestRoom(guest, 'Guest Player');
    await guest.locator('#room-code-input').fill(roomCode);
    await guest.locator('#btn-join-room').click();
    await expect(guest.locator('#online-duration')).toHaveValue('custom');
    await expect(guest.locator('#online-custom-minutes')).toHaveValue('3');
    await expect(host.locator('#room-roster .room-player')).toHaveCount(2);
    await expect(guest.locator('#room-roster .room-player')).toHaveCount(2);

    await host.locator('#btn-ready').click();
    await guest.locator('#btn-ready').click();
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
    await expect(guest.locator('#btn-settings')).toBeDisabled();

    await answerCurrentQuestion(host, 1);
    await expect(host.locator('#score-1')).toHaveText('10', { timeout: 5000 });
    await expect(guest.locator('#score-1')).toHaveText('10', { timeout: 5000 });

    await answerCurrentQuestion(guest, 2);
    await expect(host.locator('#score-2')).toHaveText('10', { timeout: 5000 });
    await expect(guest.locator('#score-2')).toHaveText('10', { timeout: 5000 });

    await host.locator('#btn-settings').click();
    await host.locator('#time-chips [data-time="120"]').click();
    await host.locator('#btn-apply-live-timer').click();
    await expect(host.locator('#timer-text')).toHaveText('02:00');
    await expect(guest.locator('#timer-text')).toHaveText('02:00', { timeout: 5000 });
    await expect(host.locator('#score-1')).toHaveText('10');
    await expect(host.locator('#score-2')).toHaveText('10');
    await expect(guest.locator('#score-1')).toHaveText('10');
    await expect(guest.locator('#score-2')).toHaveText('10');

    await host.reload();
    await expect(host.locator('#online-status')).not.toHaveText('', { timeout: 10_000 });
    await expect(host.locator('#home-modal')).toHaveClass(/hidden/, { timeout: 10_000 });
    await expect(host.locator('#timer-text')).toHaveText('02:00');
    await expect(host.locator('#score-1')).toHaveText('10');
    await expect(host.locator('#score-2')).toHaveText('10');
    await answerCurrentQuestion(host, 1);
    await expect(host.locator('#score-1')).toHaveText('20', { timeout: 5000 });
    await expect(guest.locator('#score-1')).toHaveText('20', { timeout: 5000 });
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});
