import type { BrowserContext, Page } from '@playwright/test';
import { startMockSpoolman, type MockSpoolman } from '../src/lib/server/spoolman/mock-spoolman';
import { expect, test } from './fixtures';
import {
	closeTip,
	invite,
	joinViaInvite,
	openFilament,
	openTip,
	ownerWithBuild,
	uniqueEmail
} from './helpers';

/**
 * Per-printer "Spoolman is kept up to date by". Each printer can override the chapter setting: a
 * run follows the printer it was logged on (matched by name); no printer, or a name that matches
 * none, follows the chapter. "Something else" printers are never deducted, "This app" ones are.
 * Every test makes its own chapter, build and printers, so nothing template-level changes.
 */

let mock: MockSpoolman;
test.beforeAll(async () => {
	mock = await startMockSpoolman();
});
test.afterAll(async () => {
	await mock.close();
});
test.beforeEach(() => {
	mock.reset();
});

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });
const address = () => mock.url.replace(/^https?:\/\//, '');
const today = () => new Date().toISOString().slice(0, 10);

interface ViewJson {
	filaments: { key: string; hex: string }[];
	parts: { slug: string; role: string }[];
}

/** Owner, build, two manual printers, a mock Spoolman filament linked to the handle slot. */
async function setup(page: Page, label: string) {
	const { chapterUrl, buildId } = await ownerWithBuild(page, label);
	const view = (await (await page.request.get(`/api/builds/${buildId}/view`)).json()) as ViewJson;
	const role = view.parts.find((p) => p.slug === 'handle-left')!.role;
	const hex = view.filaments.find((f) => f.key === role)!.hex.replace('#', '');
	const orgId = (
		(await (await page.request.get(`/api/builds/${buildId}/printer-jobs`)).json()) as {
			organizationId: string;
		}
	).organizationId;

	const ids: Record<string, string> = {};
	for (const name of ['Printer A', 'Printer B']) {
		const r = await page.request.post('/api/printers', {
			data: { organizationId: orgId, name, kind: 'manual' },
			headers: origin(page)
		});
		expect(r.ok()).toBe(true);
	}
	const list = (await (await page.request.get(`/api/printers?org=${orgId}`)).json()) as {
		printers: { id: string; name: string }[];
	};
	for (const p of list.printers) ids[p.name] = p.id;

	mock.addFilament({ id: 1, name: 'Cobalt Blue', color_hex: hex });
	mock.addSpool({ id: 1, filament_id: 1, initial_weight: 1000, used_weight: 0 });
	return { chapterUrl, buildId, orgId, role, ids };
}

async function gotoIntegrations(page: Page, chapterUrl: string) {
	await page.goto(`${chapterUrl}/integrations`);
	await page.waitForLoadState('networkidle');
}

/** Saves the address (the first save defaults the chapter to "This app"). */
async function connect(page: Page, chapterUrl: string) {
	await gotoIntegrations(page, chapterUrl);
	await page.getByTestId('spoolman-url').fill(address());
	await page.getByTestId('spoolman-save').click();
	await expect(page.getByTestId('spoolman-deduct')).toBeEnabled();
}

async function linkSlot(page: Page, buildId: string, role: string) {
	await page.goto(`/builds/${buildId}`);
	await page.waitForLoadState('networkidle');
	const tile = page.locator(`[data-testid="filament-tile"][data-role="${role}"]`);
	await openFilament(tile);
	await tile.getByTestId('spoolman-link').click();
	await page
		.getByTestId('spoolman-filament-option')
		.filter({ hasText: 'Cobalt Blue' })
		.first()
		.click();
	await expect(tile.getByTestId('spoolman-label')).toHaveText('Acme Cobalt Blue');
	return tile;
}

async function logRun(page: Page, buildId: string, printer?: string) {
	const res = await page.request.post(`/api/builds/${buildId}/runs`, {
		data: {
			plateNumber: 1,
			date: today(),
			result: 'Success',
			grams: 60,
			hours: 1,
			...(printer ? { printer } : {})
		}
	});
	expect(res.ok(), await res.text()).toBe(true);
}

test.describe('Spoolman per printer', () => {
	test.beforeEach(async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
	});

	test('an owner sets a printer to "Something else"; it sticks and the default names the chapter choice', async ({
		page
	}) => {
		test.setTimeout(120_000);
		const { chapterUrl, ids } = await setup(page, 'spp-ui');
		await gotoIntegrations(page, chapterUrl);
		// Without an address there is nothing to override.
		const weightsTip = await openTip(page, 'About Spoolman weights');
		await expect(weightsTip.getByTestId('spoolman-per-printer-note')).toBeVisible();
		await closeTip(page, weightsTip);
		await expect(page.getByTestId('spoolman-printers')).toHaveCount(0);

		await connect(page, chapterUrl);
		await expect(page.getByTestId('spoolman-printers')).toBeVisible();
		const helpTip = await openTip(page, 'About per-printer Spoolman weights');
		await expect(helpTip.getByTestId('spoolman-printers-help')).toContainText('This app');
		await closeTip(page, helpTip);
		const a = page.getByTestId(`spoolman-printer-${ids['Printer A']}`);
		const b = page.getByTestId(`spoolman-printer-${ids['Printer B']}`);
		await expect(a).toHaveValue('default');
		await expect(a.locator('option[value="default"]')).toHaveText(
			/Same as the chapter \(This app\)/
		);

		await b.selectOption('other');
		await expect(b).toHaveValue('other');
		await page.reload();
		await page.waitForLoadState('networkidle');
		await expect(b).toHaveValue('other');
		await expect(a).toHaveValue('default');

		// The default option follows the chapter's current choice.
		await page.getByTestId('spoolman-kept-other').check();
		await expect(a.locator('option[value="default"]')).toHaveText(
			/Same as the chapter \(Something else\)/
		);
		// Back to "same as the chapter" clears the override.
		await b.selectOption('default');
		await page.reload();
		await page.waitForLoadState('networkidle');
		await expect(b).toHaveValue('default');
	});

	test('chapter "This app", Printer B "Something else": only A and no-printer runs deduct', async ({
		page
	}) => {
		test.setTimeout(120_000);
		const { chapterUrl, buildId, orgId, role, ids } = await setup(page, 'spp-app');
		await connect(page, chapterUrl);
		await page.getByTestId(`spoolman-printer-${ids['Printer B']}`).selectOption('other');
		await expect(page.getByTestId(`spoolman-printer-${ids['Printer B']}`)).toHaveValue('other');
		await expect
			.poll(async () => {
				const r = await page.request.get(`/api/spoolman?org=${orgId}`);
				return (await r.json()).settings?.spoolmanKeptByPrinter?.[ids['Printer B']];
			})
			.toBe('other');

		const tile = await linkSlot(page, buildId, role);
		await expect(tile.getByTestId('spoolman-kept-mixed')).toBeVisible();
		expect(mock.remaining(1)).toBe(1000);

		await logRun(page, buildId, 'Printer A');
		const took = 1000 - mock.remaining(1);
		expect(took).toBeGreaterThan(0);

		await logRun(page, buildId, 'Printer B');
		expect(mock.remaining(1)).toBe(1000 - took);

		// A name that matches no printer follows the chapter, like no printer at all.
		await logRun(page, buildId);
		expect(mock.remaining(1)).toBeCloseTo(1000 - 2 * took, 5);
		await logRun(page, buildId, 'Some other printer');
		expect(mock.remaining(1)).toBeCloseTo(1000 - 3 * took, 5);
	});

	test('chapter "Something else", Printer A "This app": A deducts, no printer does not', async ({
		page
	}) => {
		test.setTimeout(120_000);
		const { chapterUrl, buildId, orgId, role, ids } = await setup(page, 'spp-rev');
		await connect(page, chapterUrl);
		await page.getByTestId('spoolman-kept-other').check();
		await expect(page.getByTestId('spoolman-kept-other')).toBeChecked();
		const a = page.getByTestId(`spoolman-printer-${ids['Printer A']}`);
		await expect(a.locator('option[value="default"]')).toHaveText(
			/Same as the chapter \(Something else\)/
		);
		await a.selectOption('app');
		await expect(a).toHaveValue('app');
		await expect
			.poll(async () => {
				const r = await page.request.get(`/api/spoolman?org=${orgId}`);
				return (await r.json()).settings?.spoolmanKeptByPrinter?.[ids['Printer A']];
			})
			.toBe('app');

		await linkSlot(page, buildId, role);
		expect(mock.remaining(1)).toBe(1000);

		await logRun(page, buildId);
		expect(mock.remaining(1)).toBe(1000);
		await logRun(page, buildId, 'Printer B');
		expect(mock.remaining(1)).toBe(1000);

		await logRun(page, buildId, 'Printer A');
		expect(mock.remaining(1)).toBeLessThan(1000);
	});

	test('an editor cannot change the per-printer choice', async ({ page, browser }) => {
		test.setTimeout(120_000);
		const { chapterUrl, orgId, ids } = await setup(page, 'spp-edit');
		await connect(page, chapterUrl);

		const contexts: BrowserContext[] = [];
		try {
			await page.goto(chapterUrl);
			const email = uniqueEmail('editor');
			const link = await invite(page, email, 'editor');
			const joined = await joinViaInvite(browser, link, 'Edie Editor', email);
			contexts.push(joined.context);
			const e = joined.page;
			await e.setViewportSize({ width: 1440, height: 900 });
			await gotoIntegrations(e, chapterUrl);
			const select = e.getByTestId(`spoolman-printer-${ids['Printer A']}`);
			if (await select.count()) await expect(select).toBeDisabled();

			const put = await e.request.put('/api/spoolman', {
				data: {
					organizationId: orgId,
					spoolmanKeptByPrinter: { [ids['Printer A']]: 'other' }
				},
				headers: origin(e)
			});
			expect(put.status()).toBe(403);
			const get = await page.request.get(`/api/spoolman?org=${orgId}`);
			expect((await get.json()).settings.spoolmanKeptByPrinter ?? {}).toEqual({});
		} finally {
			for (const c of contexts) await c.close();
		}
	});

	test('the API refuses unknown printers and bad values, and clears with null', async ({
		page
	}) => {
		test.setTimeout(120_000);
		const { chapterUrl, orgId, ids } = await setup(page, 'spp-api');
		await connect(page, chapterUrl);
		const put = (m: Record<string, unknown>) =>
			page.request.put('/api/spoolman', {
				data: { organizationId: orgId, spoolmanKeptByPrinter: m },
				headers: origin(page)
			});
		expect((await put({ 'no-such-printer': 'other' })).status()).toBe(400);
		expect((await put({ [ids['Printer A']]: 'sometimes' })).status()).toBe(400);
		expect((await put({ [ids['Printer A']]: 'other' })).ok()).toBe(true);
		expect((await put({ [ids['Printer B']]: 'app' })).ok()).toBe(true);
		const both = await (await page.request.get(`/api/spoolman?org=${orgId}`)).json();
		expect(both.settings.spoolmanKeptByPrinter).toEqual({
			[ids['Printer A']]: 'other',
			[ids['Printer B']]: 'app'
		});
		expect((await put({ [ids['Printer A']]: null })).ok()).toBe(true);
		expect((await put({ [ids['Printer B']]: 'default' })).ok()).toBe(true);
		const none = await (await page.request.get(`/api/spoolman?org=${orgId}`)).json();
		expect(none.settings.spoolmanKeptByPrinter ?? {}).toEqual({});
	});

	for (const width of [390, 360]) {
		test(`no horizontal overflow at ${width} px with the per-printer control showing`, async ({
			page
		}) => {
			test.setTimeout(120_000);
			const { chapterUrl, ids } = await setup(page, `spp-w${width}`);
			await connect(page, chapterUrl);
			await page.setViewportSize({ width, height: 844 });
			await gotoIntegrations(page, chapterUrl);
			const box = page.getByTestId('spoolman-printers');
			await expect(box).toBeVisible();
			await expect(page.getByTestId(`spoolman-printer-${ids['Printer A']}`)).toBeVisible();
			const m = await page.evaluate(() => {
				const fs = document.querySelector('[data-testid="spoolman-printers"]') as HTMLElement;
				const out = [...fs.querySelectorAll<HTMLElement>('*')]
					.filter(
						(el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1
					)
					.map((el) => el.tagName + '.' + el.className);
				return {
					out,
					scroll: document.documentElement.scrollWidth,
					client: document.documentElement.clientWidth
				};
			});
			expect(m.out, `overflowing at ${width}px`).toEqual([]);
			expect(m.scroll, `page scroll at ${width}px`).toBeLessThanOrEqual(m.client);
		});
	}
});
