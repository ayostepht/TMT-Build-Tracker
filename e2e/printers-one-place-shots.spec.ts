import type { BrowserContext, Page } from '@playwright/test';
import { startMockSpoolman, type MockSpoolman } from '../src/lib/server/spoolman/mock-spoolman';
import { MockCamera } from '../src/lib/server/printers/mock-camera';
import { MockSdcp } from '../src/lib/server/printers/mock-sdcp';
import { clientIp, expect, test } from './fixtures';
import {
	createChapter,
	invite,
	joinViaInvite,
	ownerWithBuild,
	SHOTS_ON,
	shot,
	uniqueEmail
} from './helpers';

/**
 * Pictures of the merged Printers place (pictures only; the checks are in printers-one-place.spec.ts):
 * the list with two printers (one printing a plate, one idle with a print nobody logged), the Spoolman
 * sheet, a printer's page, its connection sheet, adding (choose a kind, the form), the empty state for
 * an editor and a viewer, and the viewer's list and printer page. Each at 390 px (phone, touch),
 * 1440, 1920 and 2560 px, and 1440 px at device scale 1.25 and 1.5, light and dark, into
 * `printers-one-place/<screen>-<width>[-<scale>]-<light|dark>.png`.
 */
const DIR = 'printers-one-place';
test.skip(!SHOTS_ON, 'set SHOTS_DIR to write screenshots');

interface Look {
	label: string;
	width: number;
	height: number;
	scale: number;
	phone: boolean;
}
const LOOKS: Look[] = [
	{ label: '390', width: 390, height: 844, scale: 2, phone: true },
	{ label: '1440', width: 1440, height: 900, scale: 1, phone: false },
	{ label: '1920', width: 1920, height: 1080, scale: 1, phone: false },
	{ label: '2560', width: 2560, height: 1440, scale: 1, phone: false },
	{ label: '1440-1.25', width: 1440, height: 900, scale: 1.25, phone: false },
	{ label: '1440-1.5', width: 1440, height: 900, scale: 1.5, phone: false }
];

test('printers one place screenshots', async ({ page, browser }) => {
	test.setTimeout(900_000);
	const sdcp1 = new MockSdcp();
	const sdcp2 = new MockSdcp();
	await sdcp1.start();
	await sdcp2.start();
	const cam = new MockCamera();
	cam.fps = 5;
	const scratch = await browser.newPage();
	await scratch.setViewportSize({ width: 640, height: 360 });
	await scratch.setContent(
		'<body style="margin:0;background:#2b3f9e;display:grid;place-items:center;height:360px;font:700 64px sans-serif;color:#fff">CAM</body>'
	);
	cam.frames = [await scratch.screenshot({ type: 'jpeg', quality: 70 })];
	await scratch.close();
	await cam.start();
	const spool: MockSpoolman = await startMockSpoolman();
	const opened: BrowserContext[] = [];
	try {
		// Chapter A: two printers. Chapter B: no printers (the empty states).
		await page.setViewportSize({ width: 1440, height: 900 });
		const { buildId, chapterUrl: chapterA } = await ownerWithBuild(page, 'opl-shots');
		const org = (
			(await (await page.request.get(`/api/builds/${buildId}/printer-jobs`)).json()) as {
				organizationId: string;
			}
		).organizationId;
		const make = async (name: string, port: number, extra: object = {}) => {
			const r = await page.request.post('/api/printers', {
				data: {
					organizationId: org,
					name,
					kind: 'elegoo-sdcp',
					host: '127.0.0.1',
					port,
					secrets: { mainboardId: 'ABCDEF' },
					...extra
				}
			});
			expect(r.ok(), await r.text()).toBe(true);
			return ((await r.json()) as { printer: { id: string } }).printer.id;
		};
		const idle = (m: MockSdcp) =>
			m.set({ printStatus: 0, machineStatus: [0], progress: 0, file: '' });
		idle(sdcp1);
		idle(sdcp2);
		const printing = await make('Shop Centauri', sdcp1.port, { cameraUrl: cam.url('/video') });
		const resting = await make('Garage Centauri', sdcp2.port);
		await page.goto(`${chapterA}/printers`);
		await page.waitForLoadState('networkidle');
		// The second printer first prints a file nobody linked to a plate: it ends up under
		// "Prints not linked to a plate" with its "Link to plate…" control.
		sdcp2.printing('benchy.gcode', 8);
		await expect(page.getByTestId('job-list')).toContainText('benchy.gcode', { timeout: 20_000 });
		idle(sdcp2);
		await expect(page.getByTestId('other-jobs')).toBeVisible({ timeout: 20_000 });
		// The second printer prints plate 2 to the end: linked, finished, nobody logged it yet.
		sdcp2.printing('Plate 2 - Handle Right.gcode', 30);
		await expect(page.getByTestId('job-list')).toContainText('Plate 2', { timeout: 20_000 });
		sdcp2.set({ printStatus: 9, machineStatus: [0], progress: 100 });
		await expect(page.getByTestId('printer-unlogged')).toBeVisible({ timeout: 20_000 });
		idle(sdcp2);
		// The first one is printing plate 1 right now.
		sdcp1.printing('Plate 1 - Handle Left.gcode', 42);
		await expect(
			page
				.getByTestId('printer-card')
				.filter({ hasText: 'Shop Centauri' })
				.getByTestId('printer-plate')
		).toBeVisible({ timeout: 20_000 });

		const slugA = new URL(chapterA).pathname;
		await page.goto('/onboarding');
		await createChapter(page, `Empty chapter ${Date.now().toString(36)}`);
		const chapterB = new URL(page.url()).pathname;
		await page.goto(chapterB);
		const viewerEmail = uniqueEmail('opl-shots-viewer');
		const linkB = await invite(page, viewerEmail, 'viewer');
		await page.goto(slugA);
		const linkA = await invite(page, viewerEmail, 'viewer');
		const viewerA = await joinViaInvite(browser, linkA, 'Vera Viewer', viewerEmail);
		opened.push(viewerA.context);
		// The same viewer joins the empty chapter too.
		await viewerA.page.goto(new URL(linkB).pathname);
		await viewerA.page.getByRole('button', { name: 'Accept' }).click();
		await expect(viewerA.page).toHaveURL(/\/teams\//);

		const ownerState = await page.context().storageState();
		const viewerState = await viewerA.context.storageState();

		const setSpoolman = async (url: string | null) => {
			const r = await page.request.put('/api/spoolman', {
				data: { organizationId: org, spoolmanUrl: url },
				headers: { origin: new URL(page.url()).origin }
			});
			expect(r.ok(), await r.text()).toBe(true);
		};

		const pictures = async (look: Look, scheme: 'light' | 'dark') => {
			const tag = `${look.label}-${scheme}`;
			const contextFor = async (storageState: typeof ownerState) => {
				const c = await browser.newContext({
					viewport: { width: look.width, height: look.height },
					deviceScaleFactor: look.scale,
					isMobile: look.phone,
					hasTouch: look.phone,
					colorScheme: scheme,
					storageState,
					extraHTTPHeaders: { 'x-forwarded-for': clientIp() }
				});
				opened.push(c);
				return c.newPage();
			};
			const settle = async (p: Page) => {
				await p.waitForLoadState('networkidle');
				await p.waitForTimeout(250);
			};
			const take = async (p: Page, screen: string, full = true) =>
				shot(p, `${DIR}/${screen}-${tag}.png`, { fullPage: full });

			const o = await contextFor(ownerState);
			await o.goto(`${chapterA}/printers`);
			await expect(o.getByTestId('printer-card')).toHaveCount(2);
			await expect(
				o
					.getByTestId('printer-card')
					.filter({ hasText: 'Shop Centauri' })
					.getByTestId('printer-state')
			).toHaveText('Printing', { timeout: 20_000 });
			await expect(o.getByTestId('printer-unlogged')).toBeVisible();
			await settle(o);
			await take(o, 'list');
			// The disclosure of prints nobody linked, opened: its row offers "Link to plate…".
			await o.getByTestId('other-jobs').locator('summary').click();
			await expect(o.getByTestId('other-job-list').getByTestId('link-plate')).toBeVisible();
			// Back to the top so the sticky bars sit where they do on a fresh page in the full-page picture.
			await o.evaluate(() => {
				(document.activeElement as HTMLElement | null)?.blur();
				window.scrollTo(0, 0);
			});
			await settle(o);
			await take(o, 'list-unlinked');

			await o.goto(`${chapterA}/printers#spoolman`);
			await expect(o.getByTestId('spoolman-sheet')).toBeVisible();
			await settle(o);
			await take(o, 'spoolman-sheet', false);

			// Now the chapter has a Spoolman: each printer's settings get a "Spoolman weights" row.
			await setSpoolman(spool.url.replace(/^https?:\/\//, ''));
			await o.goto(`${chapterA}/printers/${printing}`);
			await expect(o.getByTestId('printer-settings')).toBeVisible();
			await expect(o.getByTestId(`spoolman-printer-${printing}`)).toBeVisible();
			await expect(o.getByTestId('camera-img')).toBeVisible({ timeout: 20_000 });
			await settle(o);
			await take(o, 'printer');
			await o.getByTestId('edit-printer').click();
			await expect(o.getByTestId('connection-sheet').getByTestId('printer-form')).toBeVisible();
			await settle(o);
			await take(o, 'connection-sheet', false);

			await o.goto(`${chapterA}/printers/${resting}`);
			await expect(o.getByTestId('printer-settings')).toBeVisible();
			await settle(o);
			await expect(o.getByTestId('job-list').getByTestId('link-plate')).toBeVisible();
			await take(o, 'printer-idle');

			await o.goto(`${chapterA}/printers/new`);
			await expect(o.getByTestId('printer-chooser')).toBeVisible();
			await settle(o);
			await take(o, 'add-choose');
			await o.getByTestId('option-elegoo-lan').click();
			await expect(o.getByTestId('printer-form')).toBeVisible();
			await settle(o);
			await take(o, 'add-form');

			await o.goto(`${chapterB}/printers`);
			await expect(o.getByTestId('printers-empty')).toBeVisible();
			await settle(o);
			await take(o, 'empty-editor');

			const v = await contextFor(viewerState);
			await v.goto(`${chapterB}/printers`);
			await expect(v.getByTestId('printers-empty')).toBeVisible();
			await settle(v);
			await take(v, 'empty-viewer');
			await v.goto(`${chapterA}/printers`);
			await expect(v.getByTestId('printer-card')).toHaveCount(2);
			await settle(v);
			await take(v, 'viewer-list');
			await v.goto(`${chapterA}/printers/${printing}`);
			await expect(v.getByTestId('printer-settings')).toBeVisible();
			await settle(v);
			await take(v, 'viewer-printer');
			await v.goto(`${chapterA}/printers/new`);
			await expect(v.getByTestId('add-printer-viewer')).toBeVisible();
			await settle(v);
			await take(v, 'viewer-add');
			// Back to "not set up" for the next look.
			await setSpoolman(null);
		};

		for (const look of LOOKS)
			for (const scheme of ['light', 'dark'] as const) {
				await pictures(look, scheme);
				// One context pair per round: close them so a long run does not pile up pages.
				while (opened.length > 1) await opened.pop()!.close();
			}
	} finally {
		for (const c of opened) await c.close().catch(() => {});
		idleAll([sdcp1, sdcp2]);
		await sdcp1.stop();
		await sdcp2.stop();
		await cam.stop();
		await spool.close();
	}
});

function idleAll(mocks: MockSdcp[]) {
	for (const m of mocks) m.set({ printStatus: 0, machineStatus: [0], progress: 0, file: '' });
}
