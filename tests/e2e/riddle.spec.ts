// The shared team riddle on a phone: the modal says it is the team's, and Skip asks first.
import { test, expect } from '@playwright/test';
import { hostSocket, joinAsNewcomer, resetRoom, TEAM } from './helpers';

test.beforeEach(async ({ baseURL }) => { await resetRoom(baseURL!); });

test('riddle: in warm-up my own table shows a greyed "Riddles unlock at" pill that does nothing', async ({ page }) => {
  await joinAsNewcomer(page, 'E2E Early', TEAM.pixel);
  const pill = page.locator('.lb-table-btn');
  await expect(pill).toHaveText(/^🧩 Riddles unlock (at .+|when the game starts)$/);
  await expect(pill).toBeDisabled();
  await pill.click({ force: true });
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('riddle: Skip asks for confirmation, Cancel does not skip, Skip for team does', async ({ page, baseURL }) => {
  const skips: number[] = [];
  page.on('websocket', (ws) => ws.on('framesent', (f) => {
    if (typeof f.payload === 'string' && f.payload.includes('"type":"riddleSkip"')) skips.push(Date.now());
  }));
  // A newcomer spawns beside their own table; pixel does not go first, so it keeps playing.
  await joinAsNewcomer(page, 'E2E Riddler', TEAM.pixel);
  const h = await hostSocket(baseURL!);
  try { await h.act({ type: 'host.startCompetition' }); } finally { h.close(); }

  await page.getByRole('button', { name: '🧩 Riddle', exact: true }).click();
  const modal = page.getByRole('dialog');
  await expect(modal.getByRole('heading', { name: 'Riddle' })).toBeVisible();
  await expect(modal.getByText("Your team's riddle — anyone on your team can answer")).toBeVisible();

  // Skip only asks.
  await modal.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(modal.getByText('Skip for your whole team? Everyone waits 15 s.')).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Skip for team' })).toBeVisible();

  // Cancel goes back without sending anything.
  await modal.getByRole('button', { name: 'Cancel' }).click();
  await expect(modal.getByText('Skip for your whole team? Everyone waits 15 s.')).toBeHidden();
  await expect(modal.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  expect(skips).toHaveLength(0);

  // The confirm sends exactly one riddleSkip, and the team's riddle locks.
  await modal.getByRole('button', { name: 'Skip', exact: true }).click();
  await modal.getByRole('button', { name: 'Skip for team' }).click();
  await expect(modal.getByText(/Skipped! This riddle unlocks in \d+s/)).toBeVisible();
  await expect(modal.getByText('Skip for your whole team? Everyone waits 15 s.')).toBeHidden();
  expect(skips).toHaveLength(1);
});
