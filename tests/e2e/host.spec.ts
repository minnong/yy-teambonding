// The facilitator console: PIN, start, call next with the exact confirm copy, undo, stale leader.
import { test, expect, type Page } from '@playwright/test';
import { PIN, hostSocket, resetRoom, TEAM, TEAM_UP, playerName, teamSize } from './helpers';

test.beforeEach(async ({ baseURL }) => { await resetRoom(baseURL!); });

/**
 * Types the PIN and enters. Retried because the dev server may reload the page once on the first
 * visit after a source edit, which would wipe a PIN typed in the meantime.
 */
async function enterPin(page: Page, phase: 'WARM-UP' | 'COMPETITION'): Promise<void> {
  await page.goto('/host');
  await expect(async () => {
    if (await page.locator('.h-pill').count() === 0) {
      await page.getByLabel('Host PIN').fill(PIN, { timeout: 2000 });
      await page.getByRole('button', { name: 'Enter' }).click({ timeout: 2000 });
    }
    await expect(page.locator('.h-pill')).toHaveText(phase, { timeout: 3000 });
  }).toPass({ timeout: 20_000 });
}
const openHost = (page: Page) => enterPin(page, 'WARM-UP');
const openHostInCompetition = (page: Page) => enterPin(page, 'COMPETITION');

const board = (page: Page) => page.locator('.h-board');
const callBtn = (page: Page) => page.getByRole('button', { name: 'CALL NEXT TEAM' });
const dialog = (page: Page) => page.getByRole('dialog');

test('host: start, call next shows confirm with exact copy, undo', async ({ page }) => {
  await openHost(page);
  await expect(page.locator('.h-timer-value')).toHaveText('—');
  await expect(callBtn(page)).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Undo last call' })).toBeDisabled();

  await page.getByRole('button', { name: 'START COMPETITION' }).click();
  await expect(dialog(page)).toContainText(`${TEAM_UP('otter')} goes first`);
  await expect(dialog(page)).toContainText(`${TEAM_UP('maple')} goes last`);
  await dialog(page).getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.h-pill')).toHaveText('COMPETITION');
  await expect(page.getByRole('button', { name: 'START COMPETITION' })).toBeDisabled();
  await expect(board(page)).toContainText(`✅ 1ST ${TEAM.otter}`);
  // The real roster's goes-last team is listed after the others, unranked.
  await expect(board(page).locator('.h-row-playing').last()).toContainText(`🏁 ${TEAM.maple} · goes last`);
  await expect(page.locator('.h-timer-value')).toHaveText(/^0:0\d$/);

  // Give pixel the lead from the Scores tab, so the next call is deterministic.
  await page.getByRole('tab', { name: 'Scores' }).click();
  // A double tap sends once: the one-shot guard disables every host button until the reply.
  await page.getByRole('button', { name: `Add 10 points to ${TEAM.pixel}` }).dblclick();
  await expect(page.locator('.h-adj', { hasText: TEAM.pixel })).toContainText('10 pts');
  await page.waitForTimeout(300);
  await expect(page.locator('.h-adj', { hasText: TEAM.pixel })).toContainText('10 pts');
  await page.getByRole('tab', { name: 'Run' }).click();
  await expect(page.locator('.h-next')).toHaveText(`Next up: ${TEAM.pixel!.toUpperCase()} · 10 pts`);

  await callBtn(page).click();
  await expect(page.locator('#h-confirm-text')).toHaveText(`This will call ${TEAM_UP('pixel')} (10 pts)`);
  await dialog(page).getByRole('button', { name: 'Yes, call them' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(board(page)).toContainText(`✅ 2ND ${TEAM.pixel}`);

  const undo = page.getByRole('button', { name: `Undo last call (bring back ${TEAM.pixel!.toUpperCase()})` });
  await expect(undo).toBeEnabled();
  await undo.click();
  await dialog(page).getByRole('button', { name: 'Bring them back' }).click();
  await expect(board(page).locator('.h-row-departed')).toHaveCount(1);
  await expect(board(page).locator('.h-row-playing', { hasText: TEAM.pixel })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Undo last call', exact: true })).toBeDisabled();
});

test('host: a changed leader shows the error and the confirm stays closed', async ({ page, baseURL }) => {
  const side = await hostSocket(baseURL!);
  try {
    await side.act({ type: 'host.startCompetition' });
    await side.act({ type: 'host.adjustScore', teamId: 'comet', delta: 10 });
    await openHostInCompetition(page);
    await expect(page.locator('.h-next')).toHaveText(`Next up: ${TEAM.comet!.toUpperCase()} · 10 pts`);
    await callBtn(page).click();
    await expect(page.locator('#h-confirm-text')).toHaveText(`This will call ${TEAM_UP('comet')} (10 pts)`);
    // Someone else's points land while the confirm is open: the leader is now nova.
    await side.act({ type: 'host.adjustScore', teamId: 'nova', delta: 50 });
    await dialog(page).getByRole('button', { name: 'Yes, call them' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'The leader changed, check again' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await expect(board(page).locator('.h-row-departed')).toHaveCount(1);
    await callBtn(page).click();
    await expect(page.locator('#h-confirm-text')).toHaveText(`This will call ${TEAM_UP('nova')} (50 pts)`);
  } finally { side.close(); }
});

test('host: wrong PIN is cleared and shown', async ({ page }) => {
  await page.goto('/host');
  await page.getByLabel('Host PIN').fill('0000');
  await page.getByRole('button', { name: 'Enter' }).click();
  await expect(page.locator('.h-error')).toHaveText('Wrong PIN');
  expect(await page.evaluate(() => sessionStorage.getItem('lobby.hostPin'))).toBeNull();
  await page.getByLabel('Host PIN').fill(PIN);
  await page.getByRole('button', { name: 'Enter' }).click();
  await expect(page.locator('.h-pill')).toHaveText('WARM-UP');
  expect(await page.evaluate(() => sessionStorage.getItem('lobby.hostPin'))).toBe(PIN);
});

test('host: people panel moves a player in warm-up only', async ({ page }) => {
  await openHost(page);
  await page.getByRole('tab', { name: 'People' }).click();
  await page.getByLabel(`Move ${playerName('p01')} to another team`).selectOption('pixel');
  await expect(page.locator('.h-team-head', { hasText: TEAM.pixel })).toHaveText(`${TEAM.pixel} 0/${teamSize('pixel') + 1}`);
  await expect(page.locator('.h-team-head', { hasText: TEAM.otter })).toHaveText(`${TEAM.otter} 0/${teamSize('otter') - 1}`);
  await expect(page.getByLabel('Goes first')).toHaveValue('otter');
});

/** Two raw taps at the centre of `target`, the second 150 ms after the first and after the reply. */
async function doubleTapAfterReply(page: Page, target: ReturnType<Page['locator']>, replied: () => Promise<void>): Promise<void> {
  await expect(target).toBeEnabled(); // past any earlier cooldown, so the first tap counts
  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const t0 = Date.now();
  await page.touchscreen.tap(x, y);
  await replied();
  await page.waitForTimeout(Math.max(0, 150 - (Date.now() - t0)));
  await page.touchscreen.tap(x, y); // raw input: no waiting for the button to be enabled
  await page.waitForTimeout(1000);
}

test('host: a double tap 150 ms apart sends once, even after the reply came back', async ({ page, baseURL }) => {
  await openHost(page);
  const pill = page.locator('.h-pill');
  // Pause and Resume share one grid cell: the second tap must not resume.
  await doubleTapAfterReply(page, page.getByRole('button', { name: 'Pause' }), () => expect(pill).toHaveText('PAUSED', { timeout: 140 }));
  await expect(pill).toHaveText('PAUSED');
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(pill).toHaveText('WARM-UP');

  await page.getByRole('tab', { name: 'Scores' }).click();
  const pixel = page.locator('.h-adj', { hasText: TEAM.pixel }).locator('strong');
  await doubleTapAfterReply(page, page.getByRole('button', { name: `Add 10 points to ${TEAM.pixel}` }), () => expect(pixel).toHaveText('10 pts', { timeout: 140 }));
  await expect(pixel).toHaveText('10 pts');

  // The second tap on "Yes, call them" lands on whatever is under it once the modal closes.
  const side = await hostSocket(baseURL!);
  try { await side.act({ type: 'host.startCompetition' }); } finally { side.close(); }
  await page.getByRole('tab', { name: 'Run' }).click();
  await expect(pill).toHaveText('COMPETITION');
  await callBtn(page).click();
  const ok = dialog(page).getByRole('button', { name: 'Yes, call them' });
  await expect(ok).toBeEnabled();
  await doubleTapAfterReply(page, ok, () => expect(board(page).locator('.h-row-departed')).toHaveCount(2, { timeout: 140 }));
  await expect(board(page).locator('.h-row-departed')).toHaveCount(2);
  await expect(pill).toHaveText('COMPETITION');
  await expect(page.getByRole('button', { name: 'QUICK-FIRE QUIZ' })).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});
