import { MockCamera } from '../src/lib/server/printers/mock-camera';
import { MockSdcp } from '../src/lib/server/printers/mock-sdcp';
import { expect, test } from './fixtures';
import {
	keepPrintedVisible,
	ownerWithBuild,
	plateBlock,
	setGroupBy,
	shot,
	SHOTS_ON
} from './helpers';
import {
	chooseStatus,
	confirmOnPrinter,
	loggablePlates,
	logSheet,
	plateMenu,
	plateNo,
	toPrintPlates
} from './status-helpers';
import type { Page } from '@playwright/test';

/**
 * Tracking UX batch (2026-12-15 review): a failed save while offline is loud and visible on a phone,
 * the offline strip and header state follow the connection, "Which part?" names the part first, the
 * Undo toast outlasts the old 8 s, and the Now card keeps working with a failed camera. With SHOTS_DIR
 * set, the visible states are also saved at 390 and 1440 px, light and dark.
 */

const SHOTS = 'ux-tracking-batch';
const NO_CONNECTION = 'No connection. Your change was not saved; try again.';

let sdcp: MockSdcp;
let broken: MockCamera;
const idle = () => sdcp.set({ printStatus: 0, machineStatus: [0], progress: 0, file: '' });
test.beforeAll(async () => {
	sdcp = new MockSdcp();
	await sdcp.start();
	broken = new MockCamera();
	broken.mode = 'error';
	await broken.start();
});
test.afterAll(async () => {
	idle();
	await sdcp.stop();
	await broken.stop();
});

interface ViewJson {
	plates: { number: number; parts: string[]; perPartRuns: boolean; runs: number }[];
	parts: { slug: string; name: string }[];
}
interface JobsJson {
	organizationId: string;
}

const view = async (page: Page, id: string) =>
	(await (await page.request.get(`/api/builds/${id}/view`)).json()) as ViewJson;

async function addPrinter(page: Page, buildId: string, name: string, cameraUrl?: string) {
	const { organizationId } = (await (
		await page.request.get(`/api/builds/${buildId}/printer-jobs`)
	).json()) as JobsJson;
	const created = await page.request.post('/api/printers', {
		data: {
			organizationId,
			name,
			kind: 'elegoo-sdcp',
			host: '127.0.0.1',
			port: sdcp.port,
			secrets: { mainboardId: 'ABCDEF' },
			...(cameraUrl ? { cameraUrl } : {})
		}
	});
	expect(created.ok()).toBe(true);
	return ((await created.json()).printer as { id: string }).id;
}

async function openPrintByPlate(page: Page, buildId: string) {
	await keepPrintedVisible(page, buildId);
	await page.goto(`/builds/${buildId}/print`);
	await page.waitForLoadState('networkidle');
	await setGroupBy(page, 'plate');
}

/** One picture per viewport and colour scheme; no-ops without SHOTS_DIR. */
async function shotMatrix(page: Page, name: string, prep?: () => Promise<void>) {
	if (!SHOTS_ON) return;
	const was = page.viewportSize();
	for (const [w, h] of [
		[390, 844],
		[1440, 900]
	]) {
		for (const scheme of ['light', 'dark'] as const) {
			await page.setViewportSize({ width: w, height: h });
			await page.emulateMedia({ colorScheme: scheme });
			if (prep) await prep();
			await shot(page, `${SHOTS}/${name}-${w}-${scheme}`);
		}
	}
	await page.emulateMedia({ colorScheme: null });
	if (was) await page.setViewportSize(was);
	if (prep) await prep();
}

test('Offline: a failed status change shows a visible error, the offline strip and a not-Live header', async ({
	page,
	context
}) => {
	test.setTimeout(120_000);
	await page.setViewportSize({ width: 390, height: 844 });
	const { buildId } = await ownerWithBuild(page, 'offline');
	await openPrintByPlate(page, buildId);

	// The last plate that can start, scrolled to so the top of the page is out of view.
	const blocks = toPrintPlates(page);
	const count = await blocks.count();
	expect(count).toBeGreaterThan(3);
	const last = blocks.nth(count - 1);
	const plate = await plateNo(last);
	const block = plateBlock(page, plate);
	await block.scrollIntoViewIfNeeded();
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
	await expect(page.getByTestId('sync-state')).toContainText('Live');

	await context.setOffline(true);
	await expect(page.getByTestId('offline-strip')).toBeVisible();
	await expect(page.getByTestId('offline-strip')).toContainText(
		'Offline, showing the last saved state'
	);
	await chooseStatus(block.getByTestId('plate-more'), 'Printing');

	const err = page.getByTestId('toast-error');
	await expect(err).toBeVisible();
	await expect(err).toContainText(NO_CONNECTION);
	await expect(err).toHaveAttribute('role', 'alert');
	await expect(err).toBeInViewport();
	// The page was not scrolled to the top to show it, and the plate went back to where it was.
	expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
	await expect(block.getByTestId('plate-status')).not.toHaveAttribute('data-status', 'Printing');
	await expect(page.getByTestId('sync-state')).not.toContainText('Live');
	await shotMatrix(page, 'offline-failed-save', async () => {
		await expect(err).toBeInViewport();
	});

	// Back online: the strip goes away and the header reads Live again; the change can be redone.
	await context.setOffline(false);
	await expect(page.getByTestId('offline-strip')).toBeHidden({ timeout: 30_000 });
	await expect(page.getByTestId('sync-state')).toContainText('Live', { timeout: 30_000 });
	await err.getByRole('button', { name: 'Dismiss' }).click();
	await expect(err).toBeHidden();
	await chooseStatus(block.getByTestId('plate-more'), 'Printing');
	await expect(block.getByTestId('plate-status')).toHaveAttribute('data-status', 'Printing');
});

test('The Undo toast after logging a print is still there after 9 seconds', async ({ page }) => {
	test.setTimeout(90_000);
	const { buildId } = await ownerWithBuild(page, 'undo9');
	await openPrintByPlate(page, buildId);
	const first = loggablePlates(page).first();
	await expect(first).toBeVisible();
	const plate = await plateNo(first);
	await plateMenu(plateBlock(page, plate), 'plate-log');
	const sheet = logSheet(page);
	await expect(sheet).toBeVisible();
	await sheet.getByRole('button', { name: 'Save', exact: true }).click();
	const toast = page.locator('.toasts').filter({ hasText: `Logged plate ${plate} · Success` });
	await expect(toast).toBeVisible();
	const undo = toast.getByRole('button', { name: 'Undo' });
	const t0 = Date.now();
	await expect.poll(() => Date.now() - t0, { timeout: 15_000 }).toBeGreaterThan(9000);
	await expect(undo).toBeVisible();
});

test('"Which part?" names the part first and the filament after', async ({ page }) => {
	test.setTimeout(150_000);
	await page.setViewportSize({ width: 390, height: 844 });
	idle();
	const { buildId } = await ownerWithBuild(page, 'whichpart');
	const printerId = await addPrinter(page, buildId, 'Which Centauri');
	const v = await view(page, buildId);
	const plate = v.plates.find((p) => p.perPartRuns && p.parts.length > 1);
	expect(plate, 'the kit has a plate that prints one part per run').toBeTruthy();
	const nameOf = (slug: string) => v.parts.find((p) => p.slug === slug)!.name;

	await openPrintByPlate(page, buildId);
	await chooseStatus(plateBlock(page, plate!.number).getByTestId('plate-more'), 'Printing');
	const dlg = page.getByTestId('where-printing');
	await expect(dlg).toBeVisible();
	await expect(dlg.getByTestId(`where-printer-${printerId}`)).toBeChecked();
	for (const slug of plate!.parts) {
		const opt = dlg.getByTestId(`where-part-${slug}`);
		await expect(opt).toBeVisible();
		// "Wheel Rims 1 and 4 · Sky PETG": the part's name, then a middle dot and the filament.
		const label = dlg.locator('label').filter({ has: page.getByTestId(`where-part-${slug}`) });
		await expect(label).toContainText(new RegExp(`(?:^|\\s)${nameOf(slug)} · \\S`));
	}
	await shotMatrix(page, 'which-part');
	await dlg.getByRole('button', { name: /cancel/i }).click();
	await expect(dlg).toBeHidden();
});

test('Now card with a plate printing: Log result shows, and a failed camera is one quiet line', async ({
	page
}) => {
	test.setTimeout(150_000);
	await page.setViewportSize({ width: 390, height: 844 });
	idle();
	const { buildId } = await ownerWithBuild(page, 'nowcard');
	await addPrinter(page, buildId, 'Now Centauri', broken.url('/video'));
	const v = await view(page, buildId);
	const plate = v.plates.find((p) => !p.perPartRuns && p.runs <= 1 && p.parts.length >= 1)!;

	// The printer already runs a job when the plate is started: it is linked at once.
	sdcp.printing('benchy.gcode', 12);
	await openPrintByPlate(page, buildId);
	await chooseStatus(plateBlock(page, plate.number).getByTestId('plate-more'), 'Printing');
	await confirmOnPrinter(page);
	await page.goto(`/builds/${buildId}`);
	await page.waitForLoadState('networkidle');
	await expect(page.getByTestId('printer-live')).toBeVisible({ timeout: 20_000 });

	const now = page.getByTestId('now-card');
	await expect(now.getByTestId('plate-log-result')).toBeVisible();
	const err = page.getByTestId('camera-error');
	await expect(err).toBeVisible({ timeout: 20_000 });
	await expect(err).toContainText('Camera unavailable');
	await expect(page.getByTestId('camera-retry')).toBeVisible();
	// One line: the box is no taller than a text line plus padding.
	expect((await err.boundingBox())!.height).toBeLessThan(64);
	await shotMatrix(page, 'now-card', async () => {
		await now.first().scrollIntoViewIfNeeded();
	});
	idle();
});
