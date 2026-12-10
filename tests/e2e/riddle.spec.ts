// The shared team riddle on a phone: the modal says it is the team's, and Skip asks first.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { hostSocket, joinAsNewcomer, resetRoom, RIDDLES, TEAM } from './helpers';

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

const CONFIRM = 'Skip for your whole team? Everyone waits 15 s.';

/** Counts the riddleSkip frames a page sends. */
function countSkips(page: Page): { n: number } {
  const c = { n: 0 };
  page.on('websocket', (ws) => ws.on('framesent', (f) => {
    if (typeof f.payload === 'string' && f.payload.includes('"type":"riddleSkip"')) c.n++;
  }));
  return c;
}

/**
 * Two phones on pixel (which does not go first), both at their own table in competition, with
 * A's Riddle modal open on the skip confirm. B is a second, independent browser context.
 */
async function twoTeammates(page: Page, browser: Browser, baseURL: string) {
  const skipsA = countSkips(page);
  await joinAsNewcomer(page, 'E2E Alpha', TEAM.pixel);
  const ctxB = await browser.newContext({ viewport: page.viewportSize()!, hasTouch: true, isMobile: true, baseURL });
  const b = await ctxB.newPage();
  await joinAsNewcomer(b, 'E2E Bravo', TEAM.pixel);
  const h = await hostSocket(baseURL);
  try { await h.act({ type: 'host.startCompetition' }); } finally { h.close(); }

  const modalA = page.getByRole('dialog');
  await page.getByRole('button', { name: '🧩 Riddle', exact: true }).click();
  await expect(modalA.getByText(RIDDLES[0]!.q)).toBeVisible();
  await modalA.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(modalA.getByText(CONFIRM)).toBeVisible();

  await b.getByRole('button', { name: '🧩 Riddle', exact: true }).click();
  const modalB = b.getByRole('dialog');
  await expect(modalB.getByText(RIDDLES[0]!.q)).toBeVisible();
  return { skipsA, modalA, b, modalB, close: () => ctxB.close() };
}

test("riddle: a teammate's skip closes my open skip confirm, so I cannot skip a second riddle", async ({ page, browser, baseURL }) => {
  const t = await twoTeammates(page, browser, baseURL!);
  try {
    await t.modalB.getByRole('button', { name: 'Skip', exact: true }).click();
    await t.modalB.getByRole('button', { name: 'Skip for team' }).click();

    // A: the confirm is gone, the new riddle is locked, and B's skip is named.
    await expect(t.modalA.getByText(CONFIRM)).toBeHidden();
    await expect(t.modalA.getByRole('button', { name: 'Skip for team' })).toBeHidden();
    await expect(t.modalA.getByText(RIDDLES[1]!.q)).toBeVisible();
    await expect(t.modalA.getByText(/Skipped! This riddle unlocks in \d+s/)).toBeVisible();
    await expect(page.getByText('E2E Bravo skipped the riddle — next one in 15 s')).toBeVisible();
    await page.waitForTimeout(500);
    expect(t.skipsA.n).toBe(0);
  } finally { await t.close(); }
});

test("riddle: a teammate's solve closes my open skip confirm and tells me who solved it", async ({ page, browser, baseURL }) => {
  const t = await twoTeammates(page, browser, baseURL!);
  try {
    await t.modalB.getByRole('textbox', { name: 'Your answer' }).fill(RIDDLES[0]!.answers[0]!);
    await t.modalB.getByRole('button', { name: 'Submit' }).click();

    await expect(t.modalA.getByText(CONFIRM)).toBeHidden();
    await expect(t.modalA.getByText(RIDDLES[1]!.q)).toBeVisible();
    await expect(t.modalA.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
    await expect(page.getByText('E2E Bravo solved the riddle! +30')).toBeVisible();
    // B solved it, so B gets no toast about itself.
    await expect(t.b.getByText('E2E Bravo solved the riddle! +30')).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(t.skipsA.n).toBe(0);
  } finally { await t.close(); }
});
