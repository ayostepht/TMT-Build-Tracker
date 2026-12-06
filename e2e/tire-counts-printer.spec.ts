import { MockSdcp } from '../src/lib/server/printers/mock-sdcp';
import { expect, test } from './fixtures';
import { keepPrintedVisible, ownerWithBuild, row } from './helpers';
import { chooseStatus } from './status-helpers';
import type { Page } from '@playwright/test';

/**
 * "How many tires in this print?" when a printer's job is linked to the Tires plate (plate 23, 16 identical
 * copies, alone on their plate) from the Overview, instead of linking the whole plate unasked.
 *
 * - A running job nobody linked: "Link to plate…" > Plate 23 asks the number (default all 16 left) and
 *   links exactly that many; the Now printing card says "2 of 16 pieces" with "Change…"; finishing it
 *   logs 2 of 16 ("2/16 pieces" on the Print tab).
 * - "Change…" on the card changes the number of a linked job (up, down, back to all 16).
 * - A job the app links by itself (the file name says Plate 23) takes all that are left, shows
 *   "16 of 16 pieces" with "Change…", and the log prompt asks the number (prefilled 16) before ticking.
 * - Cancelling the question leaves the job unlinked.
 * - Without a printer: a part marked Printing (Print tab) shows the same line and "Change…" on the card
 *   (the part's own list); finishing with a number chosen logs it directly, finishing a print of all
 *   that are left asks the number first.
 *
 * Set TIRE_SHOTS_DIR to also write screenshots there (phone and desktop, light and dark).
 */

const TIRES = 'tires';
const N = 16;
const PLATE = 23;
const SHOTS = process.env.TIRE_SHOTS_DIR;
const SHOT_W = Number(process.env.TIRE_SHOTS_W ?? 1440);
const SHOT_SCHEME = process.env.TIRE_SHOTS_SCHEME === 'dark' ? 'dark' : 'light';

let mock: MockSdcp;
const idle = () => mock.set({ printStatus: 0, machineStatus: [0], progress: 0, file: '' });
test.beforeAll(async () => {
	mock = new MockSdcp();
	await mock.start();
});
test.beforeEach(async ({ page }) => {
	if (!SHOTS) return;
	await page.setViewportSize({ width: SHOT_W, height: SHOT_W < 600 ? 844 : 900 });
	await page.emulateMedia({ colorScheme: SHOT_SCHEME });
});
test.afterAll(async () => {
	idle();
	await mock.stop();
});

interface ViewJson {
	runs: {
		grams?: number | null;
		plateNumber: number | null;
		partSlug: string | null;
		result: string;
		comps?: number[] | null;
	}[];
	state: Record<
		string,
		{ status: string; comps: Record<string, boolean>; printingComps?: number[] | null }
	>;
}
interface JobsJson {
	organizationId: string;
	jobs: {
		id: string;
		fileName: string;
		plateNumber: number | null;
		partSlugs: string[] | null;
		comps?: number[] | null;
	}[];
}

const linkJob = (page: Page, buildId: string, jobId: string, count: number) =>
	page.request.post(`/api/printers/jobs/${jobId}`, {
		data: { action: 'link', buildId, plateNumber: PLATE, count },
		headers: { origin: new URL(page.url()).origin }
	});

const view = async (page: Page, id: string) =>
	(await (await page.request.get(`/api/builds/${id}/view`)).json()) as ViewJson;
const jobs = async (page: Page, id: string) =>
	(await (await page.request.get(`/api/builds/${id}/printer-jobs`)).json()) as JobsJson;
const ticks = (v: ViewJson) => Object.values(v.state[TIRES].comps).filter(Boolean).length;
const sorted = (a: number[] | null | undefined) => [...(a ?? [])].sort((x, y) => x - y);
const first = (n: number) => Array.from({ length: n }, (_, i) => i);

async function setup(page: Page, label: string) {
	idle();
	const { buildId } = await ownerWithBuild(page, label);
	const { organizationId } = await jobs(page, buildId);
	const created = await page.request.post('/api/printers', {
		data: {
			organizationId,
			name: 'Tire Centauri',
			kind: 'elegoo-sdcp',
			host: '127.0.0.1',
			port: mock.port,
			secrets: { mainboardId: 'ABCDEF' }
		}
	});
	expect(created.ok()).toBe(true);
	return { buildId };
}

// Several controls render a closed copy of the same sheet: only the open dialog counts.
const sheet = (page: Page, kind: 'link' | 'change' | 'log') =>
	page.locator(`dialog[open][data-testid="copies-pick-${kind}"]`);
const count = (page: Page, kind: 'link' | 'change' | 'log') =>
	sheet(page, kind).getByTestId(`copies-pick-${kind}-count`);
const card = (page: Page) => page.getByTestId('now-card').filter({ hasText: `Plate ${PLATE}` });

async function shot(page: Page, name: string) {
	if (!SHOTS) return;
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({ path: `${SHOTS}/${name}-${SHOT_W}-${SHOT_SCHEME}.png`, fullPage: true });
}

/** The Overview shows the unlinked job; "Link to plate…" > Plate 23 opens the number question. */
async function openLinkQuestion(page: Page, buildId: string) {
	await page.goto(`/builds/${buildId}`);
	const box = page.getByTestId('unlinked-job');
	await expect(box).toBeVisible({ timeout: 20_000 });
	await box.getByTestId('link-plate').selectOption(String(PLATE));
	await expect(sheet(page, 'link')).toBeVisible();
	return box;
}

test('Linking a job to the tires plate asks how many and links exactly that many', async ({
	page
}) => {
	test.setTimeout(150_000);
	const { buildId } = await setup(page, 'tcpl');
	mock.printing('benchy.gcode', 10);

	const box = await openLinkQuestion(page, buildId);
	const dlg = sheet(page, 'link');
	await expect(dlg).toContainText('How many tires in this print?');
	await expect(dlg).toContainText(`of ${N} left`);
	await expect(count(page, 'link')).toHaveValue(String(N));
	await expect(dlg.getByTestId('copies-pick-link-confirm')).toHaveText(`Link ${N} of ${N} tires`);
	await expect(dlg.getByTestId('copies-pick-link-log')).toHaveCount(0);
	// nothing outside 1..16
	for (const bad of ['0', '17', '', 'abc']) {
		await count(page, 'link').fill(bad);
		await expect(dlg.getByTestId('copies-pick-link-confirm'), bad).toBeDisabled();
	}
	await count(page, 'link').fill('2');
	await shot(page, 'overview-link-count-sheet');

	// Cancel: nothing is linked and the chooser is back to "Link to plate…"
	await dlg.getByRole('button', { name: 'Cancel', exact: true }).last().click();
	await expect(dlg).toBeHidden();
	await expect(box.getByTestId('link-plate')).toHaveValue('');
	expect((await jobs(page, buildId)).jobs[0].plateNumber).toBeNull();
	expect((await view(page, buildId)).state[TIRES].status).toBe('To print');

	// Link 2 of 16.
	await box.getByTestId('link-plate').selectOption(String(PLATE));
	await count(page, 'link').fill('2');
	await expect(dlg.getByTestId('copies-pick-link-confirm')).toHaveText(`Link 2 of ${N} tires`);
	await dlg.getByTestId('copies-pick-link-confirm').click();
	await expect(page.getByTestId('unlinked-job')).toHaveCount(0, { timeout: 15_000 });
	await expect
		.poll(async () => sorted((await jobs(page, buildId)).jobs[0]?.comps), { timeout: 15_000 })
		.toEqual([0, 1]);
	const v = await view(page, buildId);
	expect(v.state[TIRES]).toMatchObject({ status: 'Printing', printingComps: [0, 1] });
	expect(ticks(v)).toBe(0);

	// The Now printing card says how many, with a way to change it.
	await expect(card(page)).toBeVisible();
	await expect(card(page).getByTestId('now-pieces')).toContainText(`2 of ${N} pieces`);
	await expect(card(page).getByTestId('now-copies-change')).toBeVisible();
	// no separator dot before the Change… button
	await expect(card(page).getByTestId('now-pieces')).not.toContainText('·');
	await shot(page, 'now-card-2-of-16');

	// Finish: the log prompt holds 2 (the job's number) and logs 2 of 16.
	mock.set({ printStatus: 9, machineStatus: [0], progress: 100 });
	const prompt = page.getByTestId('confirm-print-log');
	await expect(prompt).toBeVisible({ timeout: 20_000 });
	await expect(prompt.getByTestId('confirm-count')).toHaveValue('2');
	await prompt.getByTestId('confirm-grams').fill('40');
	await prompt.getByTestId('confirm-log').click();
	await expect(prompt).toBeHidden({ timeout: 15_000 });
	const after = await view(page, buildId);
	expect(after.runs.find((r) => r.partSlug === TIRES)?.grams, 'typed grams win').toBe(40);
	expect(ticks(after)).toBe(2);
	expect(after.state[TIRES].status).toBe('To print');
	const runs = after.runs.filter((r) => r.partSlug === TIRES);
	expect(runs).toHaveLength(1);
	expect(runs[0]).toMatchObject({ plateNumber: PLATE, result: 'Success', comps: [0, 1] });
	idle();

	await keepPrintedVisible(page, buildId);
	await page.goto(`/builds/${buildId}/print`);
	await expect(row(page, TIRES).getByTestId('part-pieces')).toHaveText(`2/${N} pieces`);
});

test('Cancelling the number question leaves the job unlinked and no piece printing', async ({
	page
}) => {
	test.setTimeout(150_000);
	const { buildId } = await setup(page, 'tccancel');
	mock.printing('benchy.gcode', 10);

	const box = await openLinkQuestion(page, buildId);
	const dlg = sheet(page, 'link');
	await count(page, 'link').fill('4');
	// the sheet's own Cancel (the × in the corner has the same name, the button is the last one)
	await dlg.getByRole('button', { name: 'Cancel', exact: true }).last().click();
	await expect(dlg).toBeHidden();
	await expect(box).toBeVisible();
	await expect(box.getByTestId('link-plate')).toHaveValue('');
	await expect(card(page)).toHaveCount(0);

	// still unlinked after a reload, and the server has no piece printing
	await page.reload();
	await expect(page.getByTestId('unlinked-job')).toBeVisible({ timeout: 20_000 });
	await expect(page.getByTestId('now-card')).toHaveCount(0);
	const j = (await jobs(page, buildId)).jobs[0];
	expect(j.plateNumber).toBeNull();
	expect(j.comps ?? null).toBeNull();
	const v = await view(page, buildId);
	expect(v.state[TIRES].status).toBe('To print');
	expect(v.state[TIRES].printingComps ?? null).toBeNull();
	expect(ticks(v)).toBe(0);

	await keepPrintedVisible(page, buildId);
	await page.goto(`/builds/${buildId}/print`);
	await expect(row(page, TIRES).getByTestId('part-pieces')).toHaveText(`0/${N} pieces`);
	await expect(row(page, TIRES)).toHaveAttribute('data-s', 'To print');
	idle();
});

test('A second job on the tires plate is refused until the first is logged', async ({ page }) => {
	test.setTimeout(180_000);
	const { buildId } = await setup(page, 'tcbusy');
	const mock2 = new MockSdcp();
	await mock2.start();
	try {
		const { organizationId } = await jobs(page, buildId);
		const second = await page.request.post('/api/printers', {
			data: {
				organizationId,
				name: 'Tire Second',
				kind: 'elegoo-sdcp',
				host: '127.0.0.1',
				port: mock2.port,
				secrets: { mainboardId: 'FEDCBA' }
			}
		});
		expect(second.ok()).toBe(true);
		mock.printing('first.gcode', 10);
		mock2.printing('second.gcode', 10);
		await page.goto(`/builds/${buildId}`);
		await expect(page.getByTestId('unlinked-job')).toHaveCount(2, { timeout: 30_000 });
		const list = (await jobs(page, buildId)).jobs;
		const a = list.find((j) => j.fileName.startsWith('first'))!;
		const b = list.find((j) => j.fileName.startsWith('second'))!;

		expect((await linkJob(page, buildId, a.id, 2)).ok()).toBe(true);
		const refused = await linkJob(page, buildId, b.id, 3);
		expect(refused.status()).toBe(409);
		expect(await refused.text()).toMatch(
			/Tires are already on Tire Centauri \(plate 23\)\. Only one print of them can be tracked at a time: log or dismiss that print first\./
		);
		let now = (await jobs(page, buildId)).jobs;
		expect(now.find((j) => j.id === b.id)?.plateNumber).toBeNull();
		expect(now.find((j) => j.id === a.id)?.plateNumber).toBe(PLATE);
		await page.reload();
		await expect(page.getByTestId('unlinked-job')).toHaveCount(1, { timeout: 20_000 });
		await expect(page.getByTestId('unlinked-job')).toContainText('Not linked to a plate yet');

		// The first print finishes and is logged: the second can be linked now.
		mock.set({ printStatus: 9, machineStatus: [0], progress: 100 });
		const prompt = page.getByTestId('confirm-print-log');
		await expect(prompt).toBeVisible({ timeout: 20_000 });
		await prompt.getByTestId('confirm-grams').fill('30');
		await prompt.getByTestId('confirm-log').click();
		await expect(prompt).toBeHidden({ timeout: 15_000 });
		idle();
		await expect
			.poll(async () => (await linkJob(page, buildId, b.id, 3)).status(), { timeout: 15_000 })
			.toBe(200);
		now = (await jobs(page, buildId)).jobs;
		expect(sorted(now.find((j) => j.id === b.id)?.comps)).toEqual([2, 3, 4]);
	} finally {
		mock2.set({ printStatus: 0, machineStatus: [0], progress: 0, file: '' });
		await mock2.stop();
	}
});

test('A job linked with 2 tires logs about 2/16 of the plate grams; typed grams win', async ({
	page
}) => {
	test.setTimeout(150_000);
	const { buildId } = await setup(page, 'tcgrams');
	// The plate's whole grams as the Print tab shows them ("~901 g").
	await page.goto(`/builds/${buildId}/print`);
	const group = page.getByLabel('Group by').first();
	if (await group.isVisible()) await group.selectOption('plate');
	const gramsText = await page
		.locator('.group-head')
		.filter({
			has: page.getByRole('heading', { level: 2, name: new RegExp(`^Plate ${PLATE}(?!\\d)`) })
		})
		.getByTestId('plate-grams')
		.first()
		.innerText();
	const plateGrams = Number(/([\d.]+)\s*g/.exec(gramsText.replace(/,/g, ''))?.[1]);
	expect(plateGrams, `plate grams from "${gramsText}"`).toBeGreaterThan(0);
	mock.printing('benchy.gcode', 10);
	await openLinkQuestion(page, buildId);
	await count(page, 'link').fill('2');
	await sheet(page, 'link').getByTestId('copies-pick-link-confirm').click();
	await expect(card(page).getByTestId('now-pieces')).toContainText(`2 of ${N} pieces`, {
		timeout: 15_000
	});

	mock.set({ printStatus: 9, machineStatus: [0], progress: 100 });
	const prompt = page.getByTestId('confirm-print-log');
	await expect(prompt).toBeVisible({ timeout: 20_000 });
	await prompt.getByTestId('confirm-log').click();
	await expect(prompt).toBeHidden({ timeout: 15_000 });
	idle();
	const run = (await view(page, buildId)).runs.find((r) => r.partSlug === TIRES);
	const share = (plateGrams * 2) / N;
	expect(run?.grams ?? 0).toBeGreaterThan(share * 0.9);
	expect(run?.grams ?? 0).toBeLessThan(share * 1.1);
});

test('"Change…" on the Now printing card changes the number of a linked job', async ({ page }) => {
	test.setTimeout(150_000);
	const { buildId } = await setup(page, 'tcchg');
	mock.printing('benchy.gcode', 10);
	await openLinkQuestion(page, buildId);
	await count(page, 'link').fill('2');
	await sheet(page, 'link').getByTestId('copies-pick-link-confirm').click();
	await expect(card(page).getByTestId('now-pieces')).toContainText(`2 of ${N} pieces`, {
		timeout: 15_000
	});

	const change = async (value: string, text: string) => {
		await card(page).getByTestId('now-copies-change').click();
		await expect(sheet(page, 'change')).toBeVisible();
		await expect(sheet(page, 'change')).toContainText('How many tires in this print?');
		await count(page, 'change').fill(value);
		await sheet(page, 'change').getByTestId('copies-pick-change-confirm').click();
		await expect(sheet(page, 'change')).toBeHidden();
		await expect(card(page).getByTestId('now-pieces')).toContainText(text, { timeout: 15_000 });
	};

	// the field starts at what the job holds
	await card(page).getByTestId('now-copies-change').click();
	await expect(count(page, 'change')).toHaveValue('2');
	await sheet(page, 'change').getByRole('button', { name: 'Cancel', exact: true }).last().click();

	await change('5', `5 of ${N} pieces`);
	expect(sorted((await jobs(page, buildId)).jobs[0].comps)).toEqual(first(5));
	expect((await view(page, buildId)).state[TIRES].printingComps).toEqual(first(5));

	await change('1', `1 of ${N} pieces`);
	expect(sorted((await jobs(page, buildId)).jobs[0].comps)).toEqual([0]);

	// all of them again: no list left on the job or the part
	await change(String(N), `${N} of ${N} pieces`);
	expect((await jobs(page, buildId)).jobs[0].comps ?? null).toBeNull();
	const v = await view(page, buildId);
	expect(v.state[TIRES].status).toBe('Printing');
	expect(v.state[TIRES].printingComps ?? null).toBeNull();

	// a log of a changed number: 3 of 16
	await change('3', `3 of ${N} pieces`);
	mock.set({ printStatus: 9, machineStatus: [0], progress: 100 });
	const prompt = page.getByTestId('confirm-print-log');
	await expect(prompt).toBeVisible({ timeout: 20_000 });
	await expect(prompt.getByTestId('confirm-count')).toHaveValue('3');
	await prompt.getByTestId('confirm-log').click();
	await expect(prompt).toBeHidden({ timeout: 15_000 });
	expect(ticks(await view(page, buildId))).toBe(3);
	idle();
});

test('A job linked by its file name shows 16 of 16, can be changed, and the log asks the number', async ({
	page
}) => {
	test.setTimeout(150_000);
	const { buildId } = await setup(page, 'tcauto');
	mock.printing('Plate 23 tires.gcode', 10);

	await page.goto(`/builds/${buildId}`);
	await expect(card(page)).toBeVisible({ timeout: 25_000 });
	await expect(card(page).getByTestId('now-pieces')).toContainText(`${N} of ${N} pieces`);
	await expect(card(page).getByTestId('now-copies-change')).toBeVisible();
	const j = (await jobs(page, buildId)).jobs[0];
	expect(j).toMatchObject({ plateNumber: PLATE, partSlugs: [TIRES] });
	expect(j.comps ?? null).toBeNull();
	await shot(page, 'now-card-auto-16-of-16');

	// Finish: the prompt asks "how many", prefilled with all that are left; 3 are logged.
	mock.set({ printStatus: 9, machineStatus: [0], progress: 100, file: 'Plate 23 tires.gcode' });
	const prompt = page.getByTestId('confirm-print-log');
	await expect(prompt).toBeVisible({ timeout: 20_000 });
	await expect(prompt).toContainText('How many tires in this print?');
	await expect(prompt.getByTestId('confirm-count')).toHaveValue(String(N));
	await expect(prompt).toContainText(`of ${N} left`);
	await prompt.getByTestId('confirm-count').fill('99');
	await expect(prompt.getByTestId('confirm-log')).toBeDisabled();
	await prompt.getByTestId('confirm-count').fill('3');
	await prompt.getByTestId('confirm-grams').fill('45');
	await prompt.getByTestId('confirm-log').click();
	await expect(prompt).toBeHidden({ timeout: 15_000 });
	const after = await view(page, buildId);
	expect(ticks(after)).toBe(3);
	expect(after.runs.filter((r) => r.partSlug === TIRES)[0]).toMatchObject({
		result: 'Success',
		comps: [0, 1, 2]
	});
	idle();
});

test('Without a printer: Change… on the card, and finishing an all-tires print asks the number', async ({
	page
}) => {
	test.setTimeout(150_000);
	const { buildId } = await ownerWithBuild(page, 'tcnoprinter');
	await keepPrintedVisible(page, buildId);
	await page.goto(`/builds/${buildId}/print`);
	// on a phone the grouping control is behind the Filter button and the page already groups by plate
	const group = page.getByLabel('Group by').first();
	if (await group.isVisible()) await group.selectOption('plate');
	await expect(row(page, TIRES)).toBeVisible();
	const tires = row(page, TIRES);
	await chooseStatus(tires.getByTestId('part-status'), 'Printing');
	await tires.getByTestId('piece-pick-count').fill('3');
	await tires.getByTestId('piece-pick-confirm').click();
	await expect(tires).toHaveAttribute('data-s', 'Printing');

	await page.goto(`/builds/${buildId}`);
	await expect(card(page).getByTestId('now-pieces')).toContainText(`3 of ${N} pieces`);
	await card(page).getByTestId('now-copies-change').click();
	await expect(count(page, 'change')).toHaveValue('3');
	await count(page, 'change').fill('5');
	await sheet(page, 'change').getByTestId('copies-pick-change-confirm').click();
	await expect(card(page).getByTestId('now-pieces')).toContainText(`5 of ${N} pieces`, {
		timeout: 15_000
	});
	expect((await view(page, buildId)).state[TIRES].printingComps).toEqual(first(5));
	await shot(page, 'now-card-no-printer-5-of-16');

	// A number was chosen: Printed goes straight to the log sheet, for exactly those 5.
	await chooseStatus(card(page).getByTestId('plate-status'), 'Printed');
	const log = page.getByRole('dialog', { name: /Finish & log/ });
	await expect(log).toBeVisible();
	await expect(log).toContainText(`5 of ${N} pieces`);
	await log.getByRole('button', { name: 'Success', exact: true }).click();
	await log.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(log).toBeHidden();
	expect(ticks(await view(page, buildId))).toBe(5);

	// All that are left (11) on the printer: finishing asks how many first.
	await page.goto(`/builds/${buildId}/print`);
	await chooseStatus(row(page, TIRES).getByTestId('part-status'), 'Printing');
	await expect(row(page, TIRES).getByTestId('piece-pick-count')).toHaveValue('11');
	await row(page, TIRES).getByTestId('piece-pick-confirm').click();
	await page.goto(`/builds/${buildId}`);
	await expect(card(page).getByTestId('now-pieces')).toContainText('11 of 16 pieces');
	await chooseStatus(card(page).getByTestId('plate-status'), 'Printed');
	const ask = sheet(page, 'log');
	await expect(ask).toBeVisible();
	await expect(ask).toContainText('How many tires in this print?');
	await expect(ask).toContainText('of 11 left');
	await expect(count(page, 'log')).toHaveValue('11');
	await count(page, 'log').fill('4');
	await expect(ask.getByTestId('copies-pick-log-confirm')).toHaveText('Log 4 of 11 tires…');
	await ask.getByTestId('copies-pick-log-confirm').click();
	const log2 = page.getByRole('dialog', { name: /Finish & log/ });
	await expect(log2).toBeVisible();
	await expect(log2).toContainText(`4 of ${N} pieces`);
	await log2.getByRole('button', { name: 'Success', exact: true }).click();
	await log2.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(log2).toBeHidden();
	const v = await view(page, buildId);
	expect(ticks(v)).toBe(9);
	expect(
		v.runs
			.filter((r) => r.partSlug === TIRES)
			.map((r) => r.comps?.length)
			.sort()
	).toEqual([4, 5]);
});

for (const width of [390, 360]) {
	test(`Phone ${width}px: the Now printing pieces line stays on one line and does not overflow`, async ({
		page
	}) => {
		test.setTimeout(90_000);
		const { buildId } = await ownerWithBuild(page, `tcphone${width}`);
		await page.setViewportSize({ width, height: 844 });
		await keepPrintedVisible(page, buildId);
		await page.goto(`/builds/${buildId}/print`);
		const group = page.getByLabel('Group by').first();
		if (await group.isVisible()) await group.selectOption('plate');
		const tires = row(page, TIRES);
		await expect(tires).toBeVisible();
		await chooseStatus(tires.getByTestId('part-status'), 'Printing');
		await tires.getByTestId('piece-pick-count').fill('12');
		await tires.getByTestId('piece-pick-confirm').click();
		await expect(tires).toHaveAttribute('data-s', 'Printing');

		await page.goto(`/builds/${buildId}`);
		const line = card(page).getByTestId('now-pieces');
		await expect(line).toContainText(`12 of ${N} pieces`);
		const change = card(page).getByTestId('now-copies-change');
		await expect(change).toBeVisible();
		const m = await page.evaluate(() => {
			const el = document.querySelector('[data-testid="now-pieces"]')!;
			const strong = el.querySelector('strong')!.getBoundingClientRect();
			const btn = el.querySelector('button')!.getBoundingClientRect();
			const lineBox = el.getBoundingClientRect();
			return {
				sameRow: Math.abs(btn.top + btn.height / 2 - (strong.top + strong.height / 2)) < btn.height,
				btnRight: btn.right,
				lineRight: lineBox.right,
				vw: document.documentElement.clientWidth,
				scroll: document.documentElement.scrollWidth
			};
		});
		// "12 of 16 pieces · Change…": the dot and the button follow the count on its row, inside the screen.
		expect(m.sameRow, 'the Change button sits on the count row').toBe(true);
		expect(m.btnRight).toBeLessThanOrEqual(m.vw);
		expect(m.scroll, 'no sideways scroll').toBeLessThanOrEqual(m.vw);
	});
}
