import { expect, test } from '@playwright/test';

async function openLocalGame(page) {
  await page.goto('./');
  await page.locator('#btn-play-local').click();
}

async function enterAnswer(page, team, answer) {
  const pad = page.locator(`.keypad[data-team="${team}"]`);
  for (const digit of String(answer)) {
    await pad.locator(`[data-key="${digit}"]`).click();
  }
  await pad.locator('[data-key="submit"]').click();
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

  await enterAnswer(page, team, answer);
}

async function startSelectedMatch(page) {
  await page.locator('#btn-start-match').click();
  await expect(page.locator('#countdown-overlay')).toHaveClass(/hidden/, { timeout: 5000 });
}

async function selectOnlyOperation(page, operation) {
  const target = page.locator(`#ops-chips [data-op="${operation}"]`);
  if (!(await target.evaluate(element => element.classList.contains('active')))) {
    await target.click();
  }

  for (const candidate of ['+', '-', '*', '/']) {
    if (candidate === operation) continue;
    const chip = page.locator(`#ops-chips [data-op="${candidate}"]`);
    const active = await chip.evaluate(element => element.classList.contains('active'));
    const activeCount = await page.locator('#ops-chips .chip.active').count();
    if (active && activeCount > 1) await chip.click();
  }
}

test('app brand and browser tab use the game logo', async ({ page }) => {
  await page.goto('./');
  const logo = page.locator('.brand-mark');
  await expect(logo).toBeVisible();
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', './logo.svg');
  await expect.poll(() => logo.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
  await expect(page.locator('meta[name="viewport"]')).not.toHaveAttribute('content', /user-scalable=no|maximum-scale=1/);
});

test('victory stats render player-entered team names as text', async ({ page }) => {
  await openLocalGame(page);
  await page.locator('#input-name-1').fill('<b>Blue</b>');
  await startSelectedMatch(page);

  for (let pull = 0; pull < 4; pull++) await answerCurrentQuestion(page, 1);

  await expect(page.locator('#win-modal')).not.toHaveClass(/hidden/);
  await expect(page.locator('#winner-title')).toHaveText('<b>Blue</b> Wins!');
  await expect(page.locator('.stat-card > div').first()).toHaveText('<b>Blue</b>');
  await expect(page.locator('#stats-grid .stat-card:first-child b')).toHaveCount(3);
  await expect(page.locator('#stats-grid .stat-card:first-child > div:first-child b')).toHaveCount(0);
});

test('setup, keypad feedback, scoring, streak power, knockout, rematch, and controls', async ({ page }) => {
  await openLocalGame(page);
  await expect(page.locator('#setup-modal')).toBeVisible();

  await page.locator('#ops-chips [data-op="-"]').click();
  await expect(page.locator('#ops-chips [data-op="+"]')).toHaveClass(/active/);
  await expect(page.locator('#ops-chips [data-op="-"]')).not.toHaveClass(/active/);
  await page.locator('#ops-chips [data-op="+"]').click();
  await expect(page.locator('#ops-chips [data-op="+"]')).toHaveClass(/active/);
  await page.locator('#ops-chips [data-op="*"]').click();
  await page.locator('#ops-chips [data-op="/"]').click();

  await page.locator('#diff-chips [data-diff="hard"]').click();
  await expect(page.locator('#diff-chips [data-diff="hard"]')).toHaveClass(/active/);
  await page.locator('#diff-chips [data-diff="easy"]').click();
  await page.locator('#time-chips [data-time="120"]').click();
  await page.locator('#time-chips [data-time="60"]').click();
  await page.locator('#input-name-1').fill('Blue Comets');
  await page.locator('#input-name-2').fill('Red Rockets');

  await startSelectedMatch(page);
  await expect(page.locator('#name-1')).toHaveText('Blue Comets');
  await expect(page.locator('#name-2')).toHaveText('Red Rockets');
  await expect(page.locator('#hud-name-1')).toHaveText('Blue Comets');
  await expect(page.locator('#timer-text')).toHaveText('01:00');
  await expect(page.locator('#diff-label')).toHaveText('EASY • + * /');

  const sound = page.locator('#btn-sound');
  await sound.click();
  await expect(sound).toHaveText('Muted');
  await sound.click();
  await expect(sound).toHaveText('Sound');

  const answer1 = page.locator('#ans-1');
  const pad1 = page.locator('.keypad[data-team="1"]');
  await pad1.locator('[data-key="submit"]').click();
  await expect(answer1).toHaveClass(/wrong/);

  await pad1.locator('[data-key="9"]').click();
  await pad1.locator('[data-key="8"]').click();
  await pad1.locator('[data-key="clear"]').click();
  await expect(answer1).toHaveText('?');
  await enterAnswer(page, 1, 9999);
  await expect(answer1).toHaveClass(/wrong/);
  await expect(page.locator('#panel-1')).toHaveClass(/cooldown/);
  await expect(page.locator('#panel-1')).not.toHaveClass(/cooldown/, { timeout: 1500 });

  await answerCurrentQuestion(page, 1);
  await expect(page.locator('#score-1')).toHaveText('10');
  await answerCurrentQuestion(page, 1);
  await expect(page.locator('#score-1')).toHaveText('20');
  await expect(page.locator('#streak-1')).toHaveClass(/active/);
  await answerCurrentQuestion(page, 1);
  await expect(page.locator('#score-1')).toHaveText('40');
  await expect(page.locator('#streak-1')).toHaveClass(/power/);
  await expect(page.locator('#streak-1')).toContainText('3x POWER');
  await expect(page.locator('#meter-left')).not.toHaveCSS('width', '0px');

  await answerCurrentQuestion(page, 2);
  await expect(page.locator('#score-2')).toHaveText('10');
  await expect(page.locator('#pulls-2')).toHaveText('1');
  await answerCurrentQuestion(page, 1);
  await answerCurrentQuestion(page, 1);
  await expect(page.locator('#win-modal')).not.toHaveClass(/hidden/, { timeout: 3000 });
  await expect(page.locator('#winner-title')).toHaveText('Blue Comets Wins!');
  await expect(page.locator('#stats-grid')).toContainText('Accuracy:');

  await page.locator('#btn-rematch').click();
  await expect(page.locator('#win-modal')).toHaveClass(/hidden/);
  await expect(page.locator('#countdown-overlay')).toHaveClass(/hidden/, { timeout: 5000 });
  await expect(page.locator('#score-1')).toHaveText('0');
  await answerCurrentQuestion(page, 1);
  await expect(page.locator('#score-1')).toHaveText('10');

  await page.locator('#btn-restart').click();
  await expect(page.locator('#countdown-overlay')).toHaveClass(/hidden/, { timeout: 5000 });
  await expect(page.locator('#score-1')).toHaveText('0');
  await page.locator('#btn-settings').click();
  await expect(page.locator('#setup-modal')).not.toHaveClass(/hidden/);
  await page.locator('#time-chips [data-time="0"]').click();
  await startSelectedMatch(page);
  await expect(page.locator('#timer-text')).toHaveText('∞');
});

test('each arithmetic operation produces an answerable question', async ({ page }) => {
  await openLocalGame(page);
  await page.locator('#diff-chips [data-diff="easy"]').click();

  const symbols = { '+': '+', '-': '−', '*': '×', '/': '÷' };
  for (const operation of Object.keys(symbols)) {
    if (operation !== '+') {
      await page.locator('#btn-settings').click();
      await expect(page.locator('#setup-modal')).not.toHaveClass(/hidden/);
    }

    await selectOnlyOperation(page, operation);
    await startSelectedMatch(page);
    await expect(page.locator('#q-1')).toContainText(symbols[operation]);
    await answerCurrentQuestion(page, 1);
    await expect(page.locator('#score-1')).toHaveText('10');
  }
});

test('timed match ends in a tie when neither team pulls', async ({ page }) => {
  await page.clock.install();
  await openLocalGame(page);
  await page.locator('#time-chips [data-time="60"]').click();
  await page.locator('#btn-start-match').click();
  await page.clock.runFor(2800);
  await expect(page.locator('#countdown-overlay')).toHaveClass(/hidden/);
  await page.clock.runFor(50_000);
  await expect(page.locator('#timer-text')).toHaveText('00:10');
  await expect(page.locator('#timer-pill')).toHaveClass(/urgent/);
  await page.clock.runFor(10_000);
  await page.clock.runFor(400);
  await expect(page.locator('#win-modal')).not.toHaveClass(/hidden/);
  await expect(page.locator('#winner-title')).toHaveText("It's a Tie!");
  await expect(page.locator('#winner-sub')).toContainText("Time's Up");
});

test('timed match awards the result to the team with the rope advantage', async ({ page }) => {
  await page.clock.install();
  await openLocalGame(page);
  await page.locator('#time-chips [data-time="60"]').click();
  await page.locator('#btn-start-match').click();
  await page.clock.runFor(2800);
  await answerCurrentQuestion(page, 1);
  await page.clock.runFor(60_000);
  await page.clock.runFor(400);
  await expect(page.locator('#winner-title')).toHaveText('Team Blue Wins!');
  await expect(page.locator('#winner-sub')).toContainText("Time's Up");
});

test('layout remains usable on a narrow phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openLocalGame(page);
  await expect(page.locator('#setup-modal')).toBeVisible();
  for (const id of ['btn-sound', 'btn-restart', 'btn-settings']) {
    const control = page.locator(`#${id}`);
    await expect(control).toBeVisible();
    const icon = control.locator('svg');
    await expect(icon).toBeVisible();
    const iconBounds = await icon.boundingBox();
    expect(iconBounds?.width).toBeGreaterThan(0);
    expect(iconBounds?.height).toBeGreaterThan(0);
  }
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await expect(page.locator('.brand > span:last-child')).toBeHidden();
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
      controlsRight: document.querySelector('.top-controls').getBoundingClientRect().right
    }));
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
    expect(dimensions.controlsRight).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 320, height: 812 });
  await page.locator('#btn-lobby').evaluate(element => { element.hidden = false; });
  await expect(page.locator('#btn-lobby')).toBeVisible();
  const lobbyControlsFit = await page.locator('.top-controls').evaluate(element =>
    element.getBoundingClientRect().right <= window.innerWidth
  );
  expect(lobbyControlsFit).toBe(true);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator('#input-name-1').fill('Phone Team');
  await startSelectedMatch(page);
  await expect(page.locator('#panel-1')).toBeVisible();
  await expect(page.locator('#panel-2')).toBeVisible();
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
});

test('browser back navigates within the app and pauses an active match', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('./');
  const gameUrl = page.url();

  await page.evaluate(() => history.back());
  await expect(page.locator('#home-modal')).not.toHaveClass(/hidden/);
  expect(page.url()).toBe(gameUrl);

  await openLocalGame(page);
  await page.evaluate(() => history.back());
  await expect(page.locator('#setup-modal')).toHaveClass(/hidden/);
  await expect(page.locator('#home-modal')).not.toHaveClass(/hidden/);
  expect(page.url()).toBe(gameUrl);

  await openLocalGame(page);
  await startSelectedMatch(page);
  await page.evaluate(() => history.back());
  await expect(page.locator('#pause-modal')).toBeVisible();
  const pausedTime = await page.locator('#timer-text').innerText();
  await page.waitForTimeout(1200);
  await expect(page.locator('#timer-text')).toHaveText(pausedTime);
  await expect(page.locator('#btn-resume-match')).toBeVisible();
  await expect(page.locator('#btn-pause-leave')).toBeVisible();

  await page.locator('#btn-resume-match').click();
  await expect(page.locator('#pause-modal')).toHaveClass(/hidden/);

  await page.evaluate(() => history.back());
  await expect(page.locator('#pause-modal')).toBeVisible();
  await page.locator('#btn-pause-leave').click();
  await expect(page.locator('#pause-modal')).toHaveClass(/hidden/);
  await expect(page.locator('#home-modal')).not.toHaveClass(/hidden/);
  expect(page.url()).toBe(gameUrl);
});

test('custom match time is selected in minutes and applied to the timer', async ({ page }) => {
  await openLocalGame(page);
  await page.locator('#time-chips [data-time="custom"]').click();
  await page.locator('#custom-duration-minutes').fill('5');
  await startSelectedMatch(page);
  await expect(page.locator('#timer-text')).toHaveText('05:00');
});

test('two-minute and infinite timer options are available', async ({ page }) => {
  await openLocalGame(page);
  await page.locator('#time-chips [data-time="120"]').click();
  await startSelectedMatch(page);
  await expect(page.locator('#timer-text')).toHaveText('02:00');
  await page.locator('#btn-settings').click();
  await page.locator('#time-chips [data-time="0"]').click();
  await startSelectedMatch(page);
  await expect(page.locator('#timer-text')).toHaveText('∞');
});

test('computer mode automatically plays as Team Red', async ({ page }) => {
  await page.goto('./');
  await page.locator('#btn-play-computer').click();
  await expect(page.locator('#setup-modal')).toBeVisible();
  await expect(page.locator('#input-name-2')).toHaveValue('Computer');
  await expect(page.locator('#input-name-2')).toBeDisabled();
  await startSelectedMatch(page);
  await expect(page.locator('#name-2')).toHaveText('Computer');
  await expect(page.locator('.keypad[data-team="2"] button[data-key="1"]')).toBeDisabled();
  await expect(page.locator('#score-2')).toHaveText('10', { timeout: 10_000 });
});

test('share action copies the game URL when native sharing is unavailable', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./');
  await page.locator('#btn-share-game').click();
  await expect(page.locator('#online-status')).toContainText('Game link copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('/');
});

test('legacy URL redirects to the root game entry', async ({ page }) => {
  await page.goto('./ai_studio_code.html');
  await expect(page).toHaveURL(/\/index\.html$/);
  await page.locator('#btn-play-local').click();
  await expect(page.locator('#setup-modal')).toBeVisible();
});
