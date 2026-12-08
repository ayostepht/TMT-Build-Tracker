import Database from 'better-sqlite3';
import { expect, test } from './fixtures';
import { ownerWithBuild } from './helpers';
import type { Page } from '@playwright/test';

/**
 * The Files tab counts pieces on a plate card beside "x/y printed" (`plate-pieces`), like the Print
 * tab's part row: "n/16 pieces" for the plate that holds only the tires (plate 23 of the tuned layout),
 * "n of y pieces" for a plate that carries only its share of a split part (the harness, 9 pieces, on
 * plates 17 and 18). A plate that holds several parts shows no pieces count.
 */

const DB = 'data/e2e/tmt.db';
const TIRES = 'tires';
const TIRE_PLATE = 23;
const HARNESS = 'harness';
const A = 17;
const B = 18;

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

const card = (page: Page, plate: number) => page.locator(`section.plate-card#plate-${plate}`);

/** The card's "x/y printed" meta (the pieces count is a separate span). */
const printed = (page: Page, plate: number) =>
	card(page, plate).locator('.group-head .meta').filter({ hasText: 'printed' });

async function openFiles(page: Page, buildId: string) {
	await page.goto(`/builds/${buildId}/files`);
	await page.waitForLoadState('networkidle');
}

/** Adds the harness to plate 17 of this build (its other parts stay), as print-split-plate-pieces does. */
function putOnPlateA(buildId: string) {
	const db = new Database(DB);
	try {
		const r = db
			.prepare('select parts from build_plates where build_id = ? and number = ?')
			.get(buildId, A) as { parts: string };
		const parts = JSON.parse(r.parts) as string[];
		if (!parts.includes(HARNESS)) parts.push(HARNESS);
		db.prepare('update build_plates set parts = ? where build_id = ? and number = ?').run(
			JSON.stringify(parts),
			buildId,
			A
		);
	} finally {
		db.close();
	}
}

test('the tires plate counts its pieces beside "0/1 printed"', async ({ page }) => {
	test.setTimeout(120_000);
	const { buildId } = await ownerWithBuild(page, 'fppires');
	await openFiles(page, buildId);

	await expect(card(page, TIRE_PLATE).getByTestId('plate-pieces')).toHaveText('0/16 pieces');
	await expect(printed(page, TIRE_PLATE)).toHaveText('0/1 printed');

	// Three tires printed: the count follows, the plate is still not printed.
	const res = await page.request.patch(`/api/builds/${buildId}/parts/${TIRES}`, {
		headers: origin(page),
		data: { comps: { 0: true, 1: true, 2: true } }
	});
	expect(res.ok(), await res.text()).toBe(true);
	await openFiles(page, buildId);
	await expect(card(page, TIRE_PLATE).getByTestId('plate-pieces')).toHaveText('3/16 pieces');
	await expect(printed(page, TIRE_PLATE)).toHaveText('0/1 printed');

	// A plate with several parts shows no pieces count.
	await expect(card(page, 1).getByTestId('plate-pieces')).toHaveCount(0);
});

test('a plate with only its share of a split part counts "n of y pieces"', async ({ page }) => {
	test.setTimeout(120_000);
	const { buildId } = await ownerWithBuild(page, 'fpsplit');
	putOnPlateA(buildId);
	const res = await page.request.post(`/api/builds/${buildId}/plates/pieces`, {
		headers: origin(page),
		data: { slug: HARNESS, assignment: { [A]: [0, 1, 2, 3], [B]: [4, 5, 6, 7, 8] } }
	});
	expect(res.ok(), await res.text()).toBe(true);
	await openFiles(page, buildId);

	// Plate 18 holds only the harness's five pieces; plate 17 shares its plate with other parts.
	await expect(card(page, B).getByTestId('plate-pieces')).toHaveText('0 of 5 pieces');
	await expect(printed(page, B)).toHaveText('0/1 printed');
	await expect(card(page, A).getByTestId('plate-pieces')).toHaveCount(0);

	// Logging plate 18 fills its count.
	const run = await page.request.post(`/api/builds/${buildId}/runs`, {
		headers: origin(page),
		data: { plateNumber: B, date: '2026-11-03', result: 'Success', grams: 50, hours: 2 }
	});
	expect(run.ok(), await run.text()).toBe(true);
	await openFiles(page, buildId);
	await expect(card(page, B).getByTestId('plate-pieces')).toHaveText('5 of 5 pieces');
});
