import { expect, test } from './fixtures';
import { invite, joinViaInvite, ownerWithBuild, uniqueEmail } from './helpers';
import type { Page } from '@playwright/test';

// Print planner Phase 3c: the Plan view on the Print tab. The plan is computed in the browser from the
// printers (here: Not connected ones, nothing is ever contacted) and typed times per printer. Editors
// accept it (one activity row), pin and move plates; viewers see it read-only and the API refuses them.

const settled = (page: Page) => page.waitForLoadState('networkidle');

async function orgOf(page: Page, buildId: string) {
	return (
		(await (await page.request.get(`/api/builds/${buildId}/printer-jobs`)).json()) as {
			organizationId: string;
		}
	).organizationId;
}
const originOf = (page: Page) => new URL(page.url()).origin;

async function addManual(page: Page, org: string, name: string): Promise<string> {
	const r = await page.request.post('/api/printers', {
		data: { organizationId: org, name, kind: 'manual' },
		headers: { origin: originOf(page) }
	});
	expect(r.ok()).toBe(true);
	return ((await r.json()) as { printer: { id: string } }).printer.id;
}

async function typeTime(
	page: Page,
	buildId: string,
	plate: number,
	printerId: string,
	sec: number
) {
	const r = await page.request.put(`/api/builds/${buildId}/plates/${plate}/printer-time`, {
		data: { printerId, seconds: sec },
		headers: { origin: originOf(page) }
	});
	expect(r.ok()).toBe(true);
}

/** Owner, a build, two Not connected printers and typed times for plates 1 to 3 on both. */
async function setup(page: Page, label: string) {
	const { buildId, chapterUrl } = await ownerWithBuild(page, label);
	const org = await orgOf(page, buildId);
	const tag = Date.now().toString(36);
	const a = `Alpha ${tag}`;
	const b = `Bravo ${tag}`;
	const idA = await addManual(page, org, a);
	const idB = await addManual(page, org, b);
	for (const n of [1, 2, 3]) {
		await typeTime(page, buildId, n, idA, 3 * 3600 + n * 600);
		await typeTime(page, buildId, n, idB, 5 * 3600 + n * 600);
	}
	return { buildId, chapterUrl, a, b, idA, idB };
}

async function openPlan(page: Page, buildId: string) {
	await page.goto(`/builds/${buildId}/print`);
	await settled(page);
	await page.getByTestId('print-view-plan').click();
	await expect(page.getByTestId('plan-view')).toBeVisible();
	await expect(page.getByTestId('plan-printer').first()).toBeVisible();
}

test('the Plan view proposes rows per printer, remembers the segment, and accepting writes one activity row', async ({
	page
}) => {
	test.setTimeout(150_000);
	const { buildId, a, b } = await setup(page, 'planview');

	await openPlan(page, buildId);
	await expect(page.getByTestId('plan-printer')).toHaveCount(2);
	await expect(page.getByTestId('plan-printer').filter({ hasText: a })).toContainText('Free now');
	await expect(page.getByTestId('plan-row').first()).toBeVisible();
	await expect(page.getByTestId('plan-projected')).toContainText('Projected: all plates done');

	// The segment is remembered per build.
	await page.reload();
	await settled(page);
	await expect(page.getByTestId('plan-view')).toBeVisible();

	// Accept: the plates get their planned printer, one activity row names the lot.
	const accept = page.getByTestId('plan-accept');
	await expect(accept).toBeEnabled();
	await accept.click();
	await expect(accept).toHaveText('Plan accepted');
	await page.getByTestId('print-view-parts').click();
	await expect(page.getByTestId('plate-planned').first()).toBeVisible();
	await page.goto(`/builds/${buildId}/activity`);
	await expect(page.locator('.activity')).toContainText(/accepted the plan for \d+ plates?/i);
	expect(
		await page
			.locator('.activity')
			.getByText(/accepted the plan/i)
			.count()
	).toBe(1);
	void b;
});

test('pin to a printer keeps a plate there, Move to pins to another printer, Start opens the printer question', async ({
	page
}) => {
	test.setTimeout(150_000);
	const { buildId, a, b, idB } = await setup(page, 'planpin');
	await openPlan(page, buildId);

	const row = page.getByTestId('plan-row').first();
	const plate = await row.getAttribute('data-plate');
	await row.getByTestId('plan-pin').click();
	await expect(
		page.locator(`[data-testid="plan-row"][data-plate="${plate}"]`).first().getByTestId('plan-pin')
	).toContainText('Pinned here');

	// Move it: the sheet pins it to the printer picked.
	const moving = page.locator(`[data-testid="plan-row"][data-plate="${plate}"]`).first();
	await moving.getByTestId('plan-move').click();
	const sheet = page.locator('dialog[open][data-testid="plan-sheet"]');
	await expect(sheet).toBeVisible();
	await sheet.locator(`[data-testid="plan-option"][data-printer="${idB}"]`).click();
	await expect(sheet).toBeHidden();
	await expect(
		page
			.getByTestId('plan-printer')
			.filter({ hasText: b })
			.locator(`[data-testid="plan-row"][data-plate="${plate}"]`)
			.first()
			.getByTestId('plan-pin')
	).toContainText('Pinned here');
	await expect(
		page.getByTestId('plan-printer').filter({ hasText: a }).locator(`[data-plate="${plate}"]`)
	).toHaveCount(0);

	// Start… on a free printer asks where it is printing (nothing is sent anywhere); cancel closes it.
	const start = page.getByTestId('plan-start').first();
	await expect(start).toBeVisible();
	await start.click();
	await expect(page.getByTestId('where-printing')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByTestId('where-printing')).toBeHidden();
});

test('a viewer sees the plan read-only and the API refuses their write', async ({
	page,
	browser
}) => {
	test.setTimeout(150_000);
	const { buildId, chapterUrl, idA } = await setup(page, 'planro');
	await page.goto(chapterUrl);
	const email = uniqueEmail('planro-v');
	const link = await invite(page, email, 'viewer');
	const v = await joinViaInvite(browser, link, 'Vera Viewer', email);
	try {
		await v.page.goto(`/builds/${buildId}/print`);
		await settled(v.page);
		await v.page.getByTestId('print-view-plan').click();
		await expect(v.page.getByTestId('plan-row').first()).toBeVisible();
		await expect(v.page.getByTestId('plan-projected')).toBeVisible();
		for (const id of ['plan-accept', 'plan-pin', 'plan-move', 'plan-start'])
			await expect(v.page.getByTestId(id)).toHaveCount(0);
		const r = await v.page.request.post(`/api/builds/${buildId}/plan/apply`, {
			data: { assignments: [{ plate: 1, printerId: idA }] },
			headers: { origin: originOf(v.page) }
		});
		expect(r.status()).toBe(403);
	} finally {
		await v.context.close();
	}
});
