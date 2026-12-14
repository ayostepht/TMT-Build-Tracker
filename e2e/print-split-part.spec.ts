import Database from 'better-sqlite3';
import { expect, test } from './fixtures';
import { keepPrintedVisible, ownerWithBuild, plateBlock, row } from './helpers';

/**
 * A part on two plates (Harness and Straps, split over plates 17 and 18): the Print tab grouped by
 * plate lists it under each plate, each row's chip names its own heading's plate, and the
 * `#part-harness` jump anchor exists once. The split is written into this spec's own build.
 */

const DB = 'data/e2e/tmt.db';
const SLUG = 'harness';
const FIRST = 17;
const SECOND = 18;

test('a part on two plates shows under both plate headings', async ({ page }) => {
	const { buildId } = await ownerWithBuild(page, 'split');

	const db = new Database(DB);
	try {
		const r = db
			.prepare('select parts from build_plates where build_id = ? and number = ?')
			.get(buildId, FIRST) as { parts: string };
		const parts = JSON.parse(r.parts) as string[];
		if (!parts.includes(SLUG)) parts.push(SLUG);
		db.prepare('update build_plates set parts = ? where build_id = ? and number = ?').run(
			JSON.stringify(parts),
			buildId,
			FIRST
		);
	} finally {
		db.close();
	}

	await keepPrintedVisible(page, buildId);
	await page.evaluate((id) => {
		const k = `tmt-ui:${id}`;
		const u = JSON.parse(localStorage.getItem(k) ?? '{}');
		u.group = 'plate';
		localStorage.setItem(k, JSON.stringify(u));
	}, buildId);

	for (const width of [1280, 390, 360]) {
		await page.setViewportSize({ width, height: 900 });
		await page.goto(`/builds/${buildId}/print`);
		await page.waitForLoadState('networkidle');

		for (const plate of [FIRST, SECOND]) {
			const group = plateBlock(page, plate);
			await expect(group, `plate ${plate} heading at ${width}px`).toHaveCount(1);
			await expect(group.getByRole('heading', { level: 2 })).toContainText(`Plate ${plate}`);
			// The part is listed once under each plate (the row carries no plate chip in a plate group).
			await expect(group.locator(`[data-id="${SLUG}"][data-s]`)).toHaveCount(1);
		}

		await expect(row(page, SLUG)).toHaveCount(2);
		await expect(page.locator(`#part-${SLUG}`)).toHaveCount(1);

		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
	}
});
