import { MockSdcp } from '../src/lib/server/printers/mock-sdcp';
import { expect, test } from './fixtures';
import { ownerWithBuild } from './helpers';
import type { Page } from '@playwright/test';

/**
 * The shared InfoTip ("About the result" next to the plate status control on a Now printing card).
 * The card re-renders with live printer updates; a maker at the printer must still be able to open
 * it with a real click or tap, and it must stay open across those updates. Mock printer only.
 */

let mock: MockSdcp;
const idle = () => mock.set({ printStatus: 0, machineStatus: [0], progress: 0, file: '' });
test.beforeAll(async () => {
	mock = new MockSdcp();
	await mock.start();
});
test.afterAll(async () => {
	idle();
	await mock.stop();
});

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

/** A build whose first plate with parts is printing on a mock printer; returns the Overview open. */
async function printingBuild(page: Page, label: string) {
	idle();
	const { buildId } = await ownerWithBuild(page, label);
	const view = (await (await page.request.get(`/api/builds/${buildId}/view`)).json()) as {
		plates: { number: number; parts: string[]; runs: number; perPartRuns?: boolean }[];
	};
	const plate = view.plates.find((p) => p.parts.length > 0 && p.runs === 1 && !p.perPartRuns)!;
	expect(plate).toBeTruthy();
	const jobsUrl = `/api/builds/${buildId}/printer-jobs`;
	const { organizationId } = (await (await page.request.get(jobsUrl)).json()) as {
		organizationId: string;
	};
	const created = await page.request.post('/api/printers', {
		data: {
			organizationId,
			name: 'Infotip Centauri',
			kind: 'elegoo-sdcp',
			host: '127.0.0.1',
			port: mock.port,
			secrets: { mainboardId: 'ABCDEF' }
		}
	});
	expect(created.ok()).toBe(true);
	const file = `infotip-${label}.gcode`;
	mock.printing(file, 10);
	let jobId = '';
	await expect
		.poll(
			async () => {
				const j = (await (await page.request.get(jobsUrl)).json()) as {
					jobs: { id: string; fileName: string }[];
				};
				jobId = j.jobs.find((x) => x.fileName === file)?.id ?? '';
				return jobId;
			},
			{ timeout: 20_000 }
		)
		.not.toBe('');
	const res = await page.request.post(`/api/printers/jobs/${jobId}`, {
		headers: origin(page),
		data: { action: 'link', buildId, plateNumber: plate.number }
	});
	expect(res.ok(), await res.text()).toBe(true);
	await page.goto(`/builds/${buildId}`);
	const card = page.getByTestId('now-card');
	await expect(card).toHaveCount(1, { timeout: 20_000 });
	await expect(card.getByTestId('printer-live')).toBeVisible({ timeout: 20_000 });
	const tip = card.getByRole('button', { name: 'About the result' });
	const bubble = card.getByRole('tooltip').filter({ hasText: /A success marks/ });
	return { tip, bubble, card };
}

const RESULT_TEXT = /A success marks these printed.*a failure flags them for reprint/;

test.describe('desktop (fine pointer)', () => {
	test('click opens, hover shows, Esc closes and keeps focus, click outside closes', async ({
		page
	}) => {
		test.setTimeout(60_000);
		const { tip, bubble } = await printingBuild(page, 'itdesk');

		// Accessible name is the label; the bubble text is the description, open or closed.
		await expect(tip).toHaveAccessibleName('About the result');
		await expect(tip).toHaveAccessibleDescription(RESULT_TEXT);
		await expect(tip).toHaveAttribute('aria-expanded', 'false');

		// A real click opens it (short timeout: while the bug exists the click never lands).
		await tip.click({ timeout: 8_000 });
		await expect(tip).toHaveAttribute('aria-expanded', 'true');
		await expect(bubble).toBeVisible();
		await expect(bubble).toHaveText(RESULT_TEXT);

		// It survives live printer updates re-rendering the card.
		mock.set({ progress: 40 });
		await expect(tip).toHaveAttribute('aria-expanded', 'true');

		// Esc closes it and focus stays on the button.
		await page.keyboard.press('Escape');
		await expect(tip).toHaveAttribute('aria-expanded', 'false');
		await expect(tip).toBeFocused();

		// Click opens again, then a click outside closes it.
		await tip.click();
		await expect(tip).toHaveAttribute('aria-expanded', 'true');
		await page.mouse.click(2, 2);
		await expect(tip).toHaveAttribute('aria-expanded', 'false');
		await expect(bubble).not.toHaveClass(/ds-infotip-open/);

		// Hover (mouse) shows it without a click.
		await page.mouse.move(2, 2);
		await tip.hover();
		await expect(tip).toHaveAttribute('aria-expanded', 'true');
		await expect(bubble).toBeVisible();
		await page.mouse.move(2, 2);
		await expect(tip).toHaveAttribute('aria-expanded', 'false');
		idle();
	});
});

test.describe('phone (390x844, touch)', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('tap opens, a second tap closes, bubble stays inside the viewport', async ({ page }) => {
		test.setTimeout(60_000);
		const { tip, bubble } = await printingBuild(page, 'itphone');
		await expect(tip).toHaveAccessibleName('About the result');
		await expect(tip).toHaveAccessibleDescription(RESULT_TEXT);

		await tip.tap();
		await expect(tip).toHaveAttribute('aria-expanded', 'true');
		await expect(bubble).toBeVisible();
		await expect(bubble).toHaveText(RESULT_TEXT);

		const box = (await bubble.boundingBox())!;
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(390);
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBeLessThanOrEqual(0);

		// Live updates must not close or remount it.
		mock.set({ progress: 55 });
		await expect(tip).toHaveAttribute('aria-expanded', 'true');

		await tip.tap();
		await expect(tip).toHaveAttribute('aria-expanded', 'false');
		await expect(bubble).not.toHaveClass(/ds-infotip-open/);
		idle();
	});
});
