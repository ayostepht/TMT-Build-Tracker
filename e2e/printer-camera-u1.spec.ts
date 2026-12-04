import type { Page } from '@playwright/test';
import { MockMoonraker } from '../src/lib/server/printers/mock-moonraker';
import { expect, test } from './fixtures';
import { ownerWithBuild } from './helpers';

const FILE = 'Plate 1 - Handle Left.gcode';
/** The only JSON-RPC methods the app may send to a stock U1 (reads, plus the one camera wake). */
const ALLOWED_METHODS = [
	'camera.start_monitor',
	'printer.objects.list',
	'printer.objects.subscribe',
	'server.info'
];

/** A real, decodable 640x360 JPEG, made by a scratch browser page. */
async function frame(page: Page, label: string, color: string): Promise<Buffer> {
	await page.setViewportSize({ width: 640, height: 360 });
	await page.setContent(
		`<body style="margin:0;background:${color};display:grid;place-items:center;height:360px;font:700 64px sans-serif;color:#fff">${label}</body>`
	);
	return page.screenshot({ type: 'jpeg', quality: 70 });
}

/** A mock U1 with real pictures that change every 500 ms while the camera is awake. */
async function startU1(page: Page, name: string): Promise<MockMoonraker> {
	const u1 = new MockMoonraker();
	u1.awakeMs = 8000; // the app asks again every 5 s, so the camera never sleeps while watched
	u1.frameMs = 500;
	const scratch = await page.context().newPage();
	u1.pictures = [
		await frame(scratch, `${name} 1`, '#1f6f4a'),
		await frame(scratch, `${name} 2`, '#2b3f9e'),
		await frame(scratch, `${name} 3`, '#8a4b12')
	];
	await scratch.close();
	await u1.start();
	return u1;
}

function printing(u1: MockMoonraker) {
	u1.status = {
		print_stats: { state: 'printing', filename: FILE },
		virtual_sdcard: { progress: 0.3 },
		extruder: { temperature: 220, target: 220 },
		heater_bed: { temperature: 60, target: 60 }
	};
}

async function orgId(page: Page, buildId: string): Promise<string> {
	const r = await page.request.get(`/api/builds/${buildId}/printer-jobs`);
	return ((await r.json()) as { organizationId: string }).organizationId;
}

async function addU1(page: Page, org: string, name: string, u1: MockMoonraker) {
	const created = await page.request.post('/api/printers', {
		data: {
			organizationId: org,
			name,
			kind: 'moonraker',
			host: '127.0.0.1',
			port: u1.port,
			secrets: { profile: 'snapmaker-u1' }
		}
	});
	expect(created.ok()).toBe(true);
	return ((await created.json()).printer as { id: string }).id;
}

test('Snapmaker U1 camera: woken before the first picture, pictures change, only reads and the wake are sent, wakes stop after collapse, no overflow at 390 and 360 px', async ({
	page
}) => {
	test.setTimeout(180_000);
	await page.setViewportSize({ width: 390, height: 844 });
	const u1 = await startU1(page, 'U1');
	try {
		const { buildId } = await ownerWithBuild(page, 'camera-u1');
		const org = await orgId(page, buildId);
		const id = await addU1(page, org, 'Bench U1 Cam', u1);

		await page.goto(`/builds/${buildId}`);
		await page.waitForLoadState('networkidle');
		await expect(page.getByTestId('camera-tile')).toHaveCount(0); // idle: no tile
		expect(u1.wakes.length).toBe(0); // nobody watches: nothing is sent
		// The mock answers the status subscription once per connection: reconnect to see the print.
		printing(u1);
		u1.dropClients();

		await expect(page.getByTestId('printer-live')).toBeVisible({ timeout: 30_000 });
		const tile = page.getByTestId('camera-tile');
		await expect(tile).toBeVisible({ timeout: 15_000 });
		const img = tile.getByTestId('camera-img');
		await expect(img).toBeVisible({ timeout: 20_000 });
		await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(640);
		await expect(tile).toContainText('Updates every 1 s');

		// The camera was woken before the first picture, and every request is a still.
		expect(u1.wakes.length).toBeGreaterThanOrEqual(1);
		expect(u1.events.indexOf('wake')).toBeGreaterThanOrEqual(0);
		const firstWake = u1.events.indexOf('wake');
		expect(u1.events.slice(0, firstWake).every((e) => e === 'still')).toBe(true);
		// (a still before the first wake was a 404: the picture is only there after it)

		// The picture changes: the page asks again every second, and the server serves new frames.
		const first = await img.getAttribute('src');
		await expect.poll(() => img.getAttribute('src'), { timeout: 8000 }).not.toBe(first);
		const bodies = new Set<string>();
		await expect
			.poll(
				async () => {
					const r = await page.request.get(`/api/printers/${id}/camera/snapshot`);
					expect(r.status()).toBe(200);
					expect(r.headers()['content-type']).toBe('image/jpeg');
					bodies.add((await r.body()).toString('base64'));
					return bodies.size;
				},
				{ timeout: 15_000, intervals: [400] }
			)
			.toBeGreaterThanOrEqual(2);

		// Wakes repeat about every 5 s while watched.
		await expect.poll(() => u1.wakes.length, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);

		// Layout: no horizontal overflow at 390 and 360 px.
		for (const width of [390, 360]) {
			await page.setViewportSize({ width, height: 844 });
			await tile.scrollIntoViewIfNeeded();
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth),
				`page at ${width}`
			).toBeLessThanOrEqual(width);
			const live = await page.getByTestId('printer-live').boundingBox();
			expect(live!.x + live!.width, `card at ${width}`).toBeLessThanOrEqual(width + 0.5);
			const t = await tile.boundingBox();
			expect(t!.x + t!.width, `tile at ${width}`).toBeLessThanOrEqual(width + 0.5);
		}

		// Everything the app ever sent to the printer is a read or the camera wake.
		const methods = [...new Set(u1.frames.map((f) => f.method))].filter(Boolean).sort();
		expect(
			methods.every((m) => ALLOWED_METHODS.includes(m!)),
			methods.join(', ')
		).toBe(true);
		expect(methods).toContain('camera.start_monitor');
		expect(u1.frames.every((f) => typeof f.method === 'string')).toBe(true);
		expect(u1.httpHits.map((h) => h.path).filter((p) => p.startsWith('/printer/'))).toEqual([]);

		// Collapse: no viewer, the hub lingers 30 s, then the wakes stop for good.
		const toggle = tile.getByTestId('camera-toggle');
		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect(tile.getByTestId('camera-img')).toHaveCount(0);
		let last = -1;
		let sameSince = 0;
		await expect
			.poll(
				async () => {
					const n = u1.wakes.length;
					if (n !== last) {
						last = n;
						sameSince = Date.now();
					}
					return Date.now() - sameSince;
				},
				{ timeout: 60_000, intervals: [1000], message: 'wakes never stopped after collapse' }
			)
			.toBeGreaterThan(8000);
		// Still quiet after that, and no new socket was opened.
		const settled = u1.wakes.length;
		await page.waitForTimeout(6000);
		expect(u1.wakes.length).toBe(settled);

		// Expanding wakes it again.
		await toggle.click();
		await expect(tile.getByTestId('camera-img')).toBeVisible({ timeout: 20_000 });
		expect(u1.wakes.length).toBeGreaterThan(settled);
	} finally {
		await u1.stop();
	}
});

test('Snapmaker U1 settings: Test camera wakes the camera once and shows a picture', async ({
	page
}) => {
	test.setTimeout(120_000);
	await page.setViewportSize({ width: 390, height: 844 });
	const u1 = await startU1(page, 'T');
	try {
		const { chapterUrl } = await ownerWithBuild(page, 'camera-u1-test');
		await page.goto(`${chapterUrl}/integrations`);
		await page.waitForLoadState('networkidle');
		await page.getByTestId('add-printer').click();
		await page.getByTestId('option-snapmaker-u1-lan').click();
		await page.getByLabel('Name', { exact: true }).fill('Form U1');
		await page.getByTestId('pf-host').fill('127.0.0.1');
		await page.getByTestId('pf-port').fill(String(u1.port));
		await expect(page.getByTestId('pf-camera-url')).toHaveValue('');
		expect(u1.wakes.length).toBe(0);

		await page.getByTestId('pf-camera-test').click();
		const preview = page.getByTestId('pf-camera-result').locator('img');
		await expect(preview).toBeVisible({ timeout: 20_000 });
		await expect.poll(() => preview.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(640);
		expect(u1.wakes.length).toBe(1);
		const methods = [...new Set(u1.frames.map((f) => f.method))];
		expect(
			methods.every((m) => ALLOWED_METHODS.includes(m!)),
			methods.join(', ')
		).toBe(true);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
			390
		);
	} finally {
		await u1.stop();
	}
});
