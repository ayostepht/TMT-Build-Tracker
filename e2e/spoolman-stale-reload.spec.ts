import { startMockSpoolman, type MockSpoolman } from '../src/lib/server/spoolman/mock-spoolman';
import { expect, test } from './fixtures';
import { openFilament, ownerWithBuild } from './helpers';
import { openSpoolmanSheet } from './integrations-helpers';

/**
 * A Spoolman weight must not stay stale after a reload. Linking a slot starts a refresh of the
 * linked filament. If the weight changes in Spoolman and the page reloads while that refresh is
 * still in flight, the old request caches the new weight; the reloaded page's own refresh used
 * to compare against that cache, find nothing changed and leave the old figure on screen.
 * The refresh is held at the browser, and sent from the test (not the page) so it still reaches
 * the server after the page is gone.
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

const refreshUrl = /\/api\/builds\/[^/]+\/spoolman(\?|$)/;

test('a refresh that was in flight at a reload does not leave the old weight on the page', async ({
	page
}) => {
	test.setTimeout(120_000);
	await page.setViewportSize({ width: 1440, height: 900 });
	const { chapterUrl, buildId } = await ownerWithBuild(page, 'smreload');
	const v = (await (await page.request.get(`/api/builds/${buildId}/view`)).json()) as {
		filaments: { key: string; hex: string }[];
		parts: { slug: string; role: string }[];
	};
	const role = v.parts.find((p) => p.slug === 'handle-left')!.role;
	const hex = v.filaments.find((f) => f.key === role)!.hex.replace('#', '');
	mock.addFilament({ id: 1, name: 'Cobalt Blue', color_hex: hex });
	mock.addSpool({ id: 1, filament_id: 1, initial_weight: 1000, used_weight: 100 });

	const sheet = await openSpoolmanSheet(page, chapterUrl);
	await sheet.getByTestId('spoolman-url').fill(mock.url.replace(/^https?:\/\//, ''));
	await sheet.getByTestId('spoolman-save').click();
	await expect(sheet.getByTestId('spoolman-deduct')).toBeEnabled();
	await sheet.getByTestId('spoolman-kept-other').check();

	// Hold the first refresh; the second (the reloaded page's) waits until the first has finished.
	let seenRefreshes = 0;
	let releaseFirst!: () => void;
	const firstGate = new Promise<void>((r) => (releaseFirst = r));
	let firstHeld!: () => void;
	const firstIsHeld = new Promise<void>((r) => (firstHeld = r));
	let firstDone!: () => void;
	const firstFinished = new Promise<void>((r) => (firstDone = r));
	await page.route(refreshUrl, async (route) => {
		if (route.request().method() !== 'GET' || route.request().url().includes('all=1'))
			return route.continue();
		if (seenRefreshes++ === 0) {
			firstHeld();
			await firstGate;
			// Sent by the test's own request context: it completes although the page navigated away.
			await route.fetch().catch(() => {});
			firstDone();
			return route.abort().catch(() => {});
		}
		await firstFinished;
		return route.continue();
	});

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
	await expect(tile.getByTestId('spoolman-stock')).toHaveText('900 g left');
	await firstIsHeld;

	// The weight changes in Spoolman and the page reloads while the first refresh is in flight.
	mock.spools.get(1)!.used_weight = 300;
	await page.reload({ waitUntil: 'domcontentloaded' });
	await openFilament(tile);
	await expect(tile.getByTestId('spoolman-stock')).toHaveText('900 g left');
	// Now the old refresh reaches Spoolman and caches 700 g; then the reloaded page's refresh runs.
	releaseFirst();
	await expect(tile.getByTestId('spoolman-stock')).toHaveText('700 g left', { timeout: 10_000 });
});
