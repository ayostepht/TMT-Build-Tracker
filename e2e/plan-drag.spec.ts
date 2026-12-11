import { test, expect } from './fixtures';
import type { Locator, Page } from '@playwright/test';
import {
	blockOf,
	blocksOn,
	confirmMove,
	laneOf,
	openPlan,
	plateOf,
	setupMove
} from './plan-move-helpers';

// Dragging a Plan timeline block with real mouse input (page.mouse: move, down, many small moves, up), the
// way a person does on a Mac. Runs in Chromium and WebKit (playwright.config.ts). Where the press lands on the
// block (centre, its label text, near its left edge) must not matter.

async function dragAcross(
	page: Page,
	block: Locator,
	lane: Locator,
	start: 'centre' | 'label' | 'edge'
) {
	await block.scrollIntoViewIfNeeded();
	const b = await block.boundingBox();
	const l = await lane.boundingBox();
	if (!b || !l) throw new Error('block or lane has no box');
	const y = b.y + b.height / 2;
	let x = b.x + b.width / 2;
	if (start === 'edge') x = b.x + 4;
	if (start === 'label') {
		const t = await block.locator('.ptl-text').boundingBox();
		if (!t) throw new Error('block has no label');
		x = t.x + Math.min(t.width / 2, 20);
	}
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 30, y + 10, { steps: 10 });
	await page.mouse.move(l.x + 156, l.y + l.height / 2, { steps: 15 });
}

for (const start of ['centre', 'label', 'edge'] as const) {
	test(`real mouse drag from the block ${start} to another printer lane`, async ({
		page,
		browserName
	}) => {
		test.setTimeout(150_000);
		const { buildId, idA, idB } = await setupMove(page, `drag${start}${browserName}`.slice(0, 14));
		await page.setViewportSize({ width: 1280, height: 900 });
		await openPlan(page, buildId);

		const block = blocksOn(page, idA).first();
		const plate = await plateOf(block);
		await dragAcross(page, block, laneOf(page, idB), start);

		await expect(page.getByTestId('plan-tl-ghost')).toBeVisible();
		await expect(laneOf(page, idB).getByTestId('plan-tl-drop')).toBeVisible();
		await expect(page.getByTestId('plan-tl-drop-label')).toContainText(/next: starts about/);
		// No text selection was started by the drag.
		expect(await page.evaluate(() => (getSelection()?.toString() ?? '').length)).toBe(0);
		await page.mouse.up();

		await expect(page.getByTestId('plan-tl-ghost')).toHaveCount(0);
		await confirmMove(page);
		const moved = blockOf(page, plate);
		await expect(moved).toHaveAttribute('data-printer', idB);
		await expect(moved).toHaveAttribute('data-manual', /.*/);
	});
}
