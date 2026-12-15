import { expect, test } from './fixtures';
import { ownerWithBuild, shot } from './helpers';

const SHOTS = 'shots-tabs';

// Tab bar on Overview, Print, Files and Activity: the active tab is visible (scrolled into view on
// phones) and marked current; screenshots at 360, 390 and 1440, light and dark.
test('build tab bar: order, active tab in view, screenshots', async ({ page }) => {
	await ownerWithBuild(page, 'tabbar');
	const buildUrl = page.url();
	const nav = page.getByRole('navigation', { name: 'Build sections' });
	for (const width of [360, 390, 1440]) {
		await page.setViewportSize({ width, height: 800 });
		for (const scheme of ['light', 'dark'] as const) {
			await page.emulateMedia({ colorScheme: scheme });
			for (const [tab, path, label] of [
				['overview', '', 'Overview'],
				['print', '/print', 'Print'],
				['files', '/files', 'Files'],
				['activity', '/activity', 'Activity']
			]) {
				await page.goto(buildUrl.replace(/\/$/, '') + path);
				// On phones the nav is display: contents (the bar inside it is fixed to the bottom).
				await expect(nav.getByRole('link').first()).toBeVisible();
				const active = nav.locator('[aria-current="page"]');
				await expect(active).toHaveCount(1);
				await expect(active).toHaveText(label);
				await expect
					.poll(async () =>
						active.evaluate((el) => {
							const a = el.getBoundingClientRect();
							const p = el.parentElement!.getBoundingClientRect();
							// Desktop: the strip is the nav (its row wrapper is display: contents).
							const n = p.width ? p : el.closest('nav')!.getBoundingClientRect();
							return a.left >= n.left - 1 && a.right <= n.right + 1;
						})
					)
					.toBe(true);
				await shot(page, `${SHOTS}/tabs-${tab}-${width}-${scheme}.png`);
			}
		}
	}
});

// Members leaves the same space under the chapter tab bar that Builds does (it once touched the rule).
for (const width of [390, 1440]) {
	test(`Members leaves the space under the chapter tabs that Builds has at ${width} px`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height: 900 });
		const { chapterUrl } = await ownerWithBuild(page, `mem-gap-${width}`);
		/** Distance from the tab bar's bottom edge to the top of the first thing in the page. */
		const gap = async (path: string, name: string) => {
			await page.goto(`${chapterUrl}${path}`);
			const first = page.getByRole('heading', { level: 2, name, exact: true });
			await expect(first).toBeVisible();
			await page.waitForLoadState('networkidle');
			const nav = await page.getByRole('navigation', { name: 'Chapter sections' }).boundingBox();
			const box = await first.boundingBox();
			return Math.round(box!.y - (nav!.y + nav!.height));
		};
		const builds = await gap('', 'Builds');
		const members = await gap('/members', 'Members');
		expect(members, 'Members gap under the tab bar').toBeGreaterThanOrEqual(builds - 4);
		expect(members, 'Members gap under the tab bar').toBeLessThanOrEqual(builds + 4);
		await page.emulateMedia({ colorScheme: 'light' });
		await shot(page, `${SHOTS}/members-${width}.png`);
	});
}
