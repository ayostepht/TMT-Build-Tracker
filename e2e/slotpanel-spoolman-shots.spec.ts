import { startMockSpoolman, type MockSpoolman } from '../src/lib/server/spoolman/mock-spoolman';
import { test } from './fixtures';
import { ownerWithBuild, SHOTS_ON, shot } from './helpers';
import { openSpoolmanSheet } from './integrations-helpers';

// Screenshots of the Design tab slot panel with Spoolman (#59). Runs only with SHOTS_DIR set.
test.skip(!SHOTS_ON, 'set SHOTS_DIR to write screenshots');
const OUT = 'shots-spoolman';

test('slot panel shots', async ({ browser }) => {
	test.setTimeout(180_000);
	const mock: MockSpoolman = await startMockSpoolman();
	mock.addFilament({ id: 1, name: 'Cobalt Blue', color_hex: '2B3F9E' });
	mock.addSpool({ id: 1, filament_id: 1, initial_weight: 1000, used_weight: 100 });
	const ctx = await browser.newContext({
		viewport: { width: 390, height: 844 },
		deviceScaleFactor: 2
	});
	const page = await ctx.newPage();
	try {
		const { chapterUrl, buildId } = await ownerWithBuild(page, 'slotsm');
		const shoot = async (tag: string) => {
			for (const [w, h, scheme] of [
				[390, 844, 'light'],
				[390, 844, 'dark'],
				[1440, 900, 'light']
			] as const) {
				await page.setViewportSize({ width: w, height: h });
				await page.emulateMedia({ colorScheme: scheme });
				await page.goto(`/builds/${buildId}/design`);
				await page.waitForLoadState('networkidle');
				await page
					.getByRole('tab', { name: 'Colors' })
					.click()
					.catch(() => {});
				await page.waitForTimeout(500);
				await page
					.locator('li.slot[data-role="primary"]')
					.evaluate((el) => el.scrollIntoView({ block: 'center' }));
				await page.waitForTimeout(300);
				await shot(page, `${OUT}/slotpanel-${tag}-${w}-${scheme}.png`);
			}
		};
		await shoot('unconfigured');
		const sheet = await openSpoolmanSheet(page, chapterUrl);
		await sheet.getByTestId('spoolman-url').fill(mock.url.replace(/^https?:\/\//, ''));
		await sheet.getByTestId('spoolman-save').click();
		await sheet.getByTestId('spoolman-deduct').waitFor();
		await page.waitForTimeout(500);
		await shoot('configured');
		const res = await page.request.put(`/api/builds/${buildId}/filaments/primary/spoolman`, {
			data: { filamentId: 1 }
		});
		console.log('link', res.status());
		await shoot('linked');
	} finally {
		await mock.close();
	}
});
