import type { APIResponse, Locator, Page } from '@playwright/test';
import { expect, newClientContext, test } from './fixtures';
import {
	createChapter,
	invite,
	joinViaInvite,
	ownerWithBuild,
	signUp,
	uniqueEmail
} from './helpers';
import { addManualPrinter, gotoPrinters } from './integrations-helpers';

/**
 * Printers and Integrations are one place (maintainer, 2026-12-15): the chapter's Printers tab has
 * the list, one page per printer (`/printers/<id>`), the add flow (`/printers/new`) and the
 * chapter-wide lines (automatic logging, Spoolman) under "For all printers". `/integrations`
 * answers a 308 to the list. Link printers are saved DISABLED and never dialled (made-up name).
 * Every test makes its own users and chapter, so nothing template-level changes.
 */
const LINK = 'https://shared-e2eoneplace12345678.octoeverywhere.com';

const slugOf = (chapterUrl: string) => new URL(chapterUrl).pathname.split('/').pop()!;
const originOf = (page: Page) => ({ origin: new URL(page.url()).origin });

async function orgOf(page: Page, buildId: string): Promise<string> {
	const r = await page.request.get(`/api/builds/${buildId}/printer-jobs`);
	return ((await r.json()) as { organizationId: string }).organizationId;
}

/** A printer through the API: not connected, or a disabled OctoEverywhere link (never dialled). */
async function makePrinter(
	page: Page,
	org: string,
	name: string,
	kind: 'manual' | 'link' = 'manual'
): Promise<string> {
	const data =
		kind === 'manual'
			? { organizationId: org, name, kind: 'manual' }
			: {
					organizationId: org,
					name,
					kind: 'elegoo-sdcp',
					enabled: false,
					secrets: { shareLink: LINK }
				};
	const r = await page.request.post('/api/printers', { data, headers: originOf(page) });
	expect(r.ok(), await r.text()).toBe(true);
	return ((await r.json()) as { printer: { id: string } }).printer.id;
}

const locationOf = (r: APIResponse) => r.headers()['location'] ?? '';

test('/integrations answers 308 to the Printers list; a stranger gets 404, a signed-out visitor the login', async ({
	page,
	browser
}) => {
	test.setTimeout(90_000);
	const { chapterUrl } = await ownerWithBuild(page, 'opl-redirect');
	const slug = slugOf(chapterUrl);

	const moved = await page.request.get(`/teams/${slug}/integrations`, { maxRedirects: 0 });
	expect(moved.status()).toBe(308);
	expect(new URL(locationOf(moved), page.url()).pathname).toBe(`/teams/${slug}/printers`);
	// A browser lands on the list.
	await page.goto(`/teams/${slug}/integrations`);
	await expect(page).toHaveURL(new RegExp(`/teams/${slug}/printers$`));
	await expect(page.getByTestId('autolog-section')).toBeVisible();

	// Someone who is not a member of the chapter: 404, never a redirect that confirms it exists.
	const strangerCtx = await newClientContext(browser);
	const stranger = await strangerCtx.newPage();
	await signUp(stranger, 'Sam Stranger', uniqueEmail('opl-stranger'));
	const hidden = await stranger.request.get(`/teams/${slug}/integrations`, { maxRedirects: 0 });
	expect(hidden.status()).toBe(404);
	expect(locationOf(hidden)).toBe('');
	await strangerCtx.close();

	// Signed out: the same answer as the chapter's own Printers page (the sign-in page).
	const anonCtx = await newClientContext(browser);
	const asked = await anonCtx.request.get(`/teams/${slug}/integrations`, { maxRedirects: 0 });
	const control = await anonCtx.request.get(`/teams/${slug}/printers`, { maxRedirects: 0 });
	expect(asked.status()).toBe(control.status());
	expect(asked.status()).toBeGreaterThanOrEqual(300);
	expect(asked.status()).toBeLessThan(400);
	// Both go to the sign-in page, which brings the visitor back to the page asked for.
	expect(locationOf(asked)).toMatch(/^\/login\?redirect=/);
	expect(locationOf(control)).toMatch(/^\/login\?redirect=/);
	await anonCtx.close();
});

test('the add flow: choose a kind, the form, save; the new printer opens and is on the list', async ({
	page
}) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 1440, height: 900 });
	const { chapterUrl } = await ownerWithBuild(page, 'opl-add');
	await gotoPrinters(page, chapterUrl);
	await expect(page.getByTestId('printers-empty')).toBeVisible();

	await page.getByTestId('add-printer').click();
	await expect(page).toHaveURL(/\/printers\/new$/);
	await expect(page.getByRole('heading', { level: 2, name: 'Add a printer' })).toBeVisible();
	await expect(page.getByTestId('printer-chooser')).toBeVisible();
	// The chapter tab stays "Printers" on the add page.
	const tabs = page.getByRole('navigation', { name: 'Chapter sections' });
	await expect(tabs.getByRole('link', { name: 'Printers', exact: true })).toHaveAttribute(
		'aria-current',
		'page'
	);
	// So does the top navigation's Printers entry.
	await expect(page.getByTestId('nav-printers')).toHaveAttribute('aria-current', 'page');

	await page.getByTestId('option-manual').click();
	await expect(page.getByTestId('printer-form')).toBeVisible();
	await expect(page.getByTestId('printer-chooser')).toHaveCount(0);
	// "Other kinds" goes back to the chooser, then on again.
	await page.getByRole('button', { name: 'Other kinds' }).click();
	await expect(page.getByTestId('printer-chooser')).toBeVisible();
	await page.getByTestId('option-manual').click();
	await page.getByLabel('Name', { exact: true }).fill('One-place bench');
	await page.getByTestId('pf-save').click();

	// Lands on the new printer's page.
	await expect(page).toHaveURL(/\/printers\/[^/]+$/);
	await expect(page.getByRole('heading', { level: 2, name: 'One-place bench' })).toBeVisible();
	await expect(page.getByTestId('printer-state')).toHaveText('Not connected');
	await expect(page.getByTestId('printer-settings')).toBeVisible();
	await expect(page.getByTestId('nav-printers')).toHaveAttribute('aria-current', 'page');

	// And it is on the list, with a link back to its page.
	await page.getByTestId('printer-back').click();
	await expect(page).toHaveURL(/\/printers$/);
	await expect(page.getByTestId('printer-card')).toHaveCount(1);
	await expect(page.getByTestId('printer-card')).toContainText('One-place bench');
	await expect(page.getByTestId('printers-empty')).toHaveCount(0);
	await expect(page.getByTestId('add-printer')).toHaveCount(1);
});

test('a printer page: prints, settings, the connection sheet (focus returns, secrets stay blank), remove', async ({
	page
}) => {
	test.setTimeout(120_000);
	await page.setViewportSize({ width: 1440, height: 900 });
	const { chapterUrl, buildId } = await ownerWithBuild(page, 'opl-page');
	const org = await orgOf(page, buildId);
	await makePrinter(page, org, 'Link bench', 'link');
	await makePrinter(page, org, 'Hand bench');

	// Opens from the list.
	await gotoPrinters(page, chapterUrl);
	await expect(page.getByTestId('printer-card')).toHaveCount(2);
	await page.getByTestId('printer-link').filter({ hasText: 'Link bench' }).click();
	await expect(page).toHaveURL(/\/printers\/[^/]+$/);
	await expect(page.getByRole('heading', { level: 2, name: 'Link bench' })).toBeVisible();
	await expect(page.getByTestId('printer-back')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Prints on this printer' })).toBeVisible();
	await expect(page.getByText('No prints on this printer yet.')).toBeVisible();

	// The settings, as a list.
	const settings = page.getByTestId('printer-settings');
	for (const label of ['Hours', 'Prints TPU', 'Prefers', 'Camera', 'Connection'])
		await expect(settings.getByText(label, { exact: true }).first()).toBeVisible();
	await expect(page.getByTestId('schedule-summary')).toHaveText('No schedule set');
	await expect(page.getByTestId('printer-tpu')).toContainText('Not set');
	await expect(page.getByTestId('row-connection')).toHaveText('Elegoo · OctoEverywhere link');
	await expect(page.getByTestId('row-state')).toHaveText('Monitoring stopped');

	// The connection sheet: Escape closes it and focus returns to the line that opened it.
	const opener = page.getByTestId('edit-printer');
	await opener.click();
	const sheet = page.getByTestId('connection-sheet');
	await expect(sheet.getByTestId('printer-form')).toBeVisible();
	// Secrets are never rendered back: blank, with the keep-it placeholder.
	await expect(sheet.getByTestId('pf-shareLink')).toHaveValue('');
	await expect(sheet.getByTestId('pf-shareLink')).toHaveAttribute(
		'placeholder',
		'Saved (leave blank to keep)'
	);
	expect(await page.content()).not.toContain('e2eoneplace');
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	await expect(opener).toBeFocused();
	// Cancel in the sheet closes it too, and focus returns again.
	await opener.click();
	await expect(sheet.getByTestId('printer-form')).toBeVisible();
	await sheet.getByRole('button', { name: 'Cancel' }).click();
	await expect(sheet).toBeHidden();
	await expect(opener).toBeFocused();
	// The Camera line opens the same sheet.
	await page.getByTestId('camera-open').click();
	await expect(sheet.getByTestId('printer-form')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByTestId('camera-open')).toBeFocused();

	// Remove goes back to the list.
	await page.getByTestId('remove-printer').click();
	await page.getByTestId('ask-confirm').click();
	await expect(page).toHaveURL(/\/printers$/);
	await expect(page.getByTestId('printer-card')).toHaveCount(1);
	await expect(page.getByTestId('printer-card')).toContainText('Hand bench');
});

test('a printer page of a printer with monitoring stopped has no empty card', async ({ page }) => {
	test.setTimeout(90_000);
	const { chapterUrl, buildId } = await ownerWithBuild(page, 'opl-stopped');
	const org = await orgOf(page, buildId);
	const id = await makePrinter(page, org, 'Stopped bench', 'link');
	await page.goto(`${chapterUrl}/printers/${id}`);
	await expect(page.getByRole('heading', { level: 2, name: 'Stopped bench' })).toBeVisible();
	await expect(page.getByTestId('printer-state')).toHaveText('Monitoring stopped');
	// The live card says why it has nothing to show, instead of being an empty bordered box.
	const card = page.getByTestId('printer-card');
	await expect(card.getByTestId('printer-stopped')).toBeVisible();
	await expect(card).toContainText('Monitoring is stopped.');
	expect(((await card.innerText()) ?? '').trim()).not.toBe('');
});

test("another chapter's printer, and an unknown id, answer 404", async ({ page, browser }) => {
	test.setTimeout(120_000);
	const { chapterUrl, buildId } = await ownerWithBuild(page, 'opl-404a');
	const org = await orgOf(page, buildId);
	const printerId = await makePrinter(page, org, 'Private bench');

	const otherCtx = await newClientContext(browser);
	const other = await otherCtx.newPage();
	const { chapterUrl: otherChapter } = await ownerWithBuild(other, 'opl-404b');
	const theirs = await other.goto(`${otherChapter}/printers/${printerId}`);
	expect(theirs?.status()).toBe(404);
	await expect(other.getByTestId('printer-settings')).toHaveCount(0);
	expect(await other.content()).not.toContain('Private bench');
	const unknown = await other.goto(`${otherChapter}/printers/no-such-printer`);
	expect(unknown?.status()).toBe(404);
	// Not even through the other chapter's list.
	await other.goto(`${otherChapter}/printers`);
	await expect(other.getByTestId('printer-card')).toHaveCount(0);
	await otherCtx.close();

	// The owner's own page still opens.
	const own = await page.goto(`${chapterUrl}/printers/${printerId}`);
	expect(own?.status()).toBe(200);
	await expect(page.getByRole('heading', { level: 2, name: 'Private bench' })).toBeVisible();
});

test('#spoolman opens the Spoolman sheet for an owner; Escape closes it and focus returns', async ({
	page
}) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 1440, height: 900 });
	const { chapterUrl } = await ownerWithBuild(page, 'opl-hash');

	await page.goto(`${chapterUrl}/printers#spoolman`);
	const sheet = page.getByTestId('spoolman-sheet');
	await expect(sheet).toBeVisible();
	await expect(sheet.getByTestId('spoolman-url')).toBeVisible();
	await expect(page.getByTestId('spoolman-state')).toHaveText('Not set up');
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();

	// Without the hash it stays shut; the Spoolman line opens it, and Escape returns focus to it.
	await page.goto(`${chapterUrl}/printers`);
	await expect(page.getByTestId('autolog-section')).toBeVisible();
	await expect(sheet).toBeHidden();
	const line = page.getByTestId('team-spoolman');
	await line.click();
	await expect(sheet).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	await expect(line).toBeFocused();
});

test('keyboard: Tab reaches the settings lines of a printer page in order; Escape closes a sheet', async ({
	page
}) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 1440, height: 900 });
	const { chapterUrl } = await ownerWithBuild(page, 'opl-keys');
	await addManualPrinter(page, chapterUrl, 'Keys bench');
	await page.waitForLoadState('networkidle');

	const active = () =>
		page.evaluate(() => {
			const el = document.activeElement as HTMLElement | null;
			return {
				id: el?.getAttribute('data-testid') ?? '',
				text: (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
			};
		});
	// Tab from the top of the page until the first settings line (Hours) has focus.
	await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
	let reached = false;
	for (let i = 0; i < 80 && !reached; i++) {
		await page.keyboard.press('Tab');
		reached = (await active()).id === 'schedule-open';
	}
	expect(reached, 'Tab reaches the Hours line').toBe(true);
	// Then the rest of the lines, in the order they are shown (a not-connected printer has no Camera line).
	const order: string[] = [];
	for (let i = 0; i < 4; i++) {
		await page.keyboard.press('Tab');
		order.push((await active()).text);
	}
	expect(order[0]).toContain('Prints TPU');
	expect(order[1]).toContain('Prefers');
	expect(order[2]).toContain('Connection');
	expect(order[3]).toContain('Remove printer');

	// Space or Enter opens a sheet from the keyboard; Escape closes it and focus is back on its line.
	await page.getByTestId('prefs-open').focus();
	await page.keyboard.press('Enter');
	const prefs = page.getByTestId('prefs-sheet');
	await expect(prefs).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(prefs).toBeHidden();
	await expect(page.getByTestId('prefs-open')).toBeFocused();
	const hours = page.getByTestId('schedule-sheet');
	// Focus and Enter together, retried as a unit: focus may still be settling after the last sheet.
	await expect(async () => {
		await page.getByTestId('schedule-open').focus();
		await page.keyboard.press('Enter');
		await expect(hours).toBeVisible({ timeout: 2000 });
	}).toPass();
	await page.keyboard.press('Escape');
	await expect(hours).toBeHidden();
	await expect(page.getByTestId('schedule-open')).toBeFocused();
});

test('a viewer reads the list and a printer page; nothing can be added or changed', async ({
	page,
	browser
}) => {
	test.setTimeout(150_000);
	const { chapterUrl, buildId } = await ownerWithBuild(page, 'opl-viewer');
	const org = await orgOf(page, buildId);
	await makePrinter(page, org, 'Look bench');
	await makePrinter(page, org, 'Link look', 'link'); // a connected printer: the logging line shows
	await page.goto(chapterUrl);
	const email = uniqueEmail('opl-viewer');
	const link = await invite(page, email, 'viewer');
	const { context, page: v } = await joinViaInvite(browser, link, 'Vera Viewer', email);
	const base = new URL(chapterUrl).pathname;

	await v.goto(`${base}/printers`);
	await expect(v.getByTestId('printer-card')).toHaveCount(2);
	await expect(v.getByTestId('add-printer')).toHaveCount(0);
	await expect(v.getByTestId('printer-unlogged')).toHaveCount(0);
	// The chapter-wide lines are values, with the read-only sentence; no link or unlink controls.
	await expect(v.getByTestId('autolog')).toHaveCount(0);
	await expect(v.getByTestId('autolog-value')).toHaveText(/^(On|Off)$/);
	await expect(v.getByTestId('autolog-section')).toContainText(
		'Only chapter owners and editors can change these.'
	);
	await expect(v.getByTestId('team-spoolman')).not.toHaveJSProperty('tagName', 'BUTTON');
	await expect(v.getByRole('button', { name: /Unlink|Link to/ })).toHaveCount(0);
	// Hours are readable from the card; the link reads "Prints and hours".
	await expect(
		v.getByTestId('printer-card').filter({ hasText: 'Look bench' }).getByTestId('printer-schedule')
	).toContainText('Prints and hours');

	// One printer's page: settings as values with the read-only sentence, no controls.
	await v.getByTestId('printer-link').filter({ hasText: 'Look bench' }).click();
	const settings = v.getByTestId('printer-settings');
	await expect(settings).toBeVisible();
	await expect(settings).toContainText('Only chapter owners and editors can change these.');
	await expect(v.getByTestId('schedule-summary')).toHaveText('No schedule set');
	for (const id of [
		'schedule-open',
		'prefs-open',
		'camera-open',
		'edit-printer',
		'remove-printer',
		'toggle-printer'
	])
		await expect(v.getByTestId(id), id).toHaveCount(0);
	await expect(v.getByRole('button', { name: /Unlink/ })).toHaveCount(0);

	// The add page tells a viewer why there is nothing to add.
	await v.goto(`${base}/printers/new`);
	await expect(v.getByTestId('add-printer-viewer')).toContainText(
		'Only chapter owners and editors can add printers.'
	);
	await expect(v.getByTestId('printer-chooser')).toHaveCount(0);
	await expect(v.getByTestId('printer-form')).toHaveCount(0);

	// And the server refuses a viewer's attempt (UI hiding is not access control).
	const refused = await v.request.post('/api/printers', {
		data: { organizationId: org, name: 'Sneaky', kind: 'manual' },
		headers: originOf(v)
	});
	expect(refused.status()).toBe(403);
	const list = await page.request.get(`/api/printers?org=${org}`);
	const names = ((await list.json()) as { printers: { name: string }[] }).printers.map(
		(p) => p.name
	);
	expect(names).not.toContain('Sneaky');
	await context.close();
});

for (const width of [360, 390]) {
	test(`the chapter tab bar has four tabs and fits at ${width} px; Printers stays current on its sub-pages`, async ({
		page
	}) => {
		test.setTimeout(90_000);
		await page.setViewportSize({ width, height: 844 });
		const { chapterUrl, buildId } = await ownerWithBuild(page, `opl-tabs${width}`);
		const printerId = await makePrinter(page, await orgOf(page, buildId), 'Tab bench');

		for (const path of ['', '/printers', '/printers/new', `/printers/${printerId}`]) {
			await page.goto(`${chapterUrl}${path}`);
			await page.waitForLoadState('networkidle');
			const nav = page.getByRole('navigation', { name: 'Chapter sections' });
			await expect(nav.getByRole('link')).toHaveText(['Builds', 'Members', 'Printers', 'Stats']);
			const m = await page.evaluate(() => {
				const n = document.querySelector('nav[aria-label="Chapter sections"]') as HTMLElement;
				const last = n.querySelector('a:last-child') as HTMLElement;
				return {
					page: document.documentElement.scrollWidth - innerWidth,
					scrolls: n.scrollWidth - n.clientWidth,
					lastRight: last.getBoundingClientRect().right
				};
			});
			expect(m.page, `${path || '/'} page overflow`).toBeLessThanOrEqual(0);
			expect(m.scrolls, `${path || '/'} tab bar scrolls sideways`).toBeLessThanOrEqual(0);
			expect(m.lastRight, `${path || '/'} last tab`).toBeLessThanOrEqual(width);
			const current = nav.locator('[aria-current="page"]');
			await expect(current).toHaveText(path.startsWith('/printers') ? 'Printers' : 'Builds');
		}
	});
}

test('the chapter switcher shows the chapter being viewed on the first load of its page', async ({
	page
}) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 1440, height: 900 });
	const { chapterUrl } = await ownerWithBuild(page, 'opl-switch');
	await page.goto(chapterUrl);
	const nameA = await page.getByRole('heading', { level: 1 }).first().innerText();
	// A second chapter becomes the active one.
	await createChapter(page, `Second ${Date.now().toString(36)}`);
	const shown = page.locator('select[aria-label="Chapter"] option:checked');
	await expect(shown).not.toHaveText(nameA);

	// Opening the first chapter's Printers page: the switcher follows the page, not the old session.
	await gotoPrinters(page, chapterUrl);
	await expect(shown).toHaveText(nameA);
});

for (const width of [390, 1440]) {
	test(`the Printers pages leave the the space under the chapter tabs that Builds has at ${width} px`, async ({
		page
	}) => {
		test.setTimeout(90_000);
		await page.setViewportSize({ width, height: 900 });
		const { chapterUrl, buildId } = await ownerWithBuild(page, `opl-gap-${width}`);
		const org = await orgOf(page, buildId);
		const id = await makePrinter(page, org, 'Gap printer');

		/** Distance from the tab bar's bottom edge to the top of the first thing in the page. */
		const gap = async (path: string, first: Locator) => {
			await page.goto(`${chapterUrl}${path}`);
			await expect(first).toBeVisible();
			await page.waitForLoadState('networkidle');
			const nav = await page.getByRole('navigation', { name: 'Chapter sections' }).boundingBox();
			const box = await first.boundingBox();
			return Math.round(box!.y - (nav!.y + nav!.height));
		};
		const builds = await gap('', page.getByRole('heading', { level: 2, name: 'Builds' }));
		const list = await gap(
			'/printers',
			page.getByRole('heading', { level: 2, name: 'Printers', exact: true })
		);
		const detail = await gap(`/printers/${id}`, page.getByTestId('printer-back'));
		const add = await gap('/printers/new', page.getByRole('link', { name: /Printers/ }).last());
		// Builds has 16 px of margin (19 px to its centred heading); the Printers pages must not touch the bar.
		for (const [name, g] of Object.entries({ list, detail, add })) {
			expect(g, `${name} gap under the tab bar`).toBeGreaterThanOrEqual(builds - 4);
			expect(g, `${name} gap under the tab bar`).toBeLessThanOrEqual(builds + 4);
		}
	});
}
