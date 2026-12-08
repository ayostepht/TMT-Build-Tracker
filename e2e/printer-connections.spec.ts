import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { ownerWithBuild } from './helpers';
import { gotoIntegrations } from './integrations-helpers';

/**
 * r49, API level: the connection options list, a manual (not connected) printer, and the
 * OctoEverywhere link for every printer type that can use one. Links are saved DISABLED and never
 * tested here: the suite runs on a self-hosted server with real DNS, and a link is a made-up name
 * that must never be looked up or dialled. Hosted-site (public mode) rules are covered in
 * src/lib/server/printers/connections.test.ts, because one e2e server runs in one mode.
 */
const LINK = 'https://shared-e2elinktoken1234.octoeverywhere.com';

const send = (page: Page, method: 'post' | 'patch' | 'delete', url: string, data?: unknown) =>
	(page.request as APIRequestContext)[method](url, {
		data,
		headers: { origin: new URL(page.url()).origin }
	});

test('connection options, a manual printer, and link printers of every type', async ({ page }) => {
	const { buildId } = await ownerWithBuild(page, 'connections');
	// The workspace the build lives in (the chapter or the personal one).
	const view = await (await page.request.get(`/api/builds/${buildId}/view`)).json();
	const org: string = view.build.organizationId;

	// The one list the setup UI renders from.
	const opts = await (await page.request.get('/api/printers/options')).json();
	expect(opts.hosted).toBe(false);
	const keys = opts.connectionOptions.map((o: { key: string }) => o.key);
	expect(keys).toEqual([
		'elegoo-lan',
		'octoeverywhere-elegoo',
		'octoeverywhere-klipper',
		'octoeverywhere-octoprint',
		'klipper-lan',
		'snapmaker-u1-lan',
		'centauri-cosmos-lan',
		'octoprint-lan',
		'bambu-lan',
		'manual'
	]);
	expect(opts.connectionOptions.every((o: { available: boolean }) => o.available)).toBe(true);
	expect(
		opts.connectionOptions
			.filter((o: { verifiedOnHardware: boolean }) => o.verifiedOnHardware)
			.map((o: { key: string }) => o.key)
	).toEqual([
		'elegoo-lan',
		'octoeverywhere-elegoo',
		'octoeverywhere-klipper',
		'klipper-lan',
		'snapmaker-u1-lan',
		'centauri-cosmos-lan'
	]);
	// Signed-out callers get nothing.
	const anon = await page.context().browser()!.newContext();
	expect((await anon.request.get('/api/printers/options')).status()).toBe(401);
	await anon.close();

	// Manual printer: a name is enough.
	const mres = await send(page, 'post', '/api/printers', {
		organizationId: org,
		name: 'Garage printer',
		kind: 'manual'
	});
	expect(mres.status()).toBe(200);
	const manual = (await mres.json()).printer;
	expect(manual).toMatchObject({
		kind: 'manual',
		connection: 'manual',
		host: 'manual',
		port: null,
		status: null,
		blocked: null,
		secretsSet: [],
		cameraEnabled: false,
		enabled: true
	});
	const test = await (
		await send(page, 'post', '/api/printers/test', { organizationId: org, id: manual.id })
	).json();
	expect(test).toMatchObject({ connected: false, manual: true });
	expect(test.message).toMatch(/not connected/);
	const cam = await (await page.request.get(`/api/printers/${manual.id}/camera`)).json();
	expect(cam).toMatchObject({ supported: false, available: false });
	// "Where is it printing?" on a manual printer: the plate is validated, nothing is queued.
	const exp = await send(page, 'post', `/api/printers/${manual.id}/expect`, {
		buildId,
		plateNumber: 99
	});
	expect(exp.status()).toBe(400);
	expect((await exp.json()).error).toMatch(/Unknown plate/);

	// Link printers of each kind, saved disabled. The link is never returned.
	for (const [kind, extra] of [
		['elegoo-sdcp', {}],
		['moonraker', { apiKey: 'KEY' }],
		['octoprint', { apiKey: 'KEY' }]
	] as const) {
		const r = await send(page, 'post', '/api/printers', {
			organizationId: org,
			name: `Link ${kind}`,
			kind,
			enabled: false,
			secrets: { shareLink: LINK, ...extra }
		});
		expect(r.status(), kind).toBe(200);
		const text = await r.text();
		expect(text).not.toMatch(/shared-|octoeverywhere\.com|KEY/);
		const p = JSON.parse(text).printer;
		expect(p).toMatchObject({ kind, connection: 'link', host: 'octoeverywhere', blocked: null });
		expect(p.secretsSet).toContain('shareLink');
		expect(p.cameraUrl).toBeNull();
	}

	// Bambu LAN cannot use a link; a bad link is refused without echoing it.
	const bambu = await send(page, 'post', '/api/printers', {
		organizationId: org,
		name: 'Bambu',
		kind: 'bambu-lan',
		secrets: { shareLink: LINK }
	});
	expect(bambu.status()).toBe(400);
	expect((await bambu.json()).error).toMatch(/Bambu Lab printers cannot be reached/);
	const bad = await send(page, 'post', '/api/printers', {
		organizationId: org,
		name: 'Bad',
		kind: 'moonraker',
		secrets: { shareLink: 'https://evil.example/shared-secret' }
	});
	expect(bad.status()).toBe(400);
	expect(await bad.text()).not.toContain('evil.example');

	// The list: every printer, and no secret anywhere.
	const list = await (await page.request.get(`/api/printers?org=${org}`)).json();
	expect(list.printers).toHaveLength(4);
	expect(JSON.stringify(list)).not.toMatch(/shared-|secretEnc|KEY/);

	// A manual printer becomes a connected one only with an address, and back.
	const up = await send(page, 'patch', `/api/printers/${manual.id}`, { kind: 'octoprint' });
	expect(up.status()).toBe(400);
	const back = await send(page, 'patch', `/api/printers/${manual.id}`, { name: 'Garage' });
	expect((await back.json()).printer).toMatchObject({ name: 'Garage', kind: 'manual' });

	// Clean up.
	for (const p of list.printers)
		expect((await send(page, 'delete', `/api/printers/${p.id}`)).status()).toBeLessThan(300);
});

test('a Snapmaker U1 on Klipper shows the paxx12 camera hint and fills the stream address', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const { chapterUrl } = await ownerWithBuild(page, 'u1hint');
	await gotoIntegrations(page, chapterUrl);
	await page.getByTestId('add-printer').click();
	await page.getByTestId('option-klipper-lan').click();
	await expect(page.getByTestId('printer-form')).toBeVisible();
	const hint = page.getByTestId('pf-camera-u1-hint');
	await expect(hint).toHaveCount(0);
	await page.getByLabel('Model (optional)').selectOption({ label: 'U1' });
	await expect(hint).toBeVisible();
	await page.getByTestId('pf-host').fill('192.0.2.7');
	await expect(hint).toContainText('http://192.0.2.7/webcam/stream.mjpg?fps=15');
	await expect(hint).toContainText('http://192.0.2.7/webcam/snapshot.jpg');
	await page.getByTestId('pf-camera-u1-use').click();
	await expect(page.getByTestId('pf-camera-url')).toHaveValue(
		'http://192.0.2.7/webcam/stream.mjpg?fps=15'
	);
	const dir = process.env.U1_SHOTS;
	if (dir) {
		await hint.scrollIntoViewIfNeeded();
		await page.screenshot({ path: `${dir}/u1-hint-390-light.png` });
		await page.setViewportSize({ width: 1440, height: 900 });
		await hint.scrollIntoViewIfNeeded();
		await page.screenshot({ path: `${dir}/u1-hint-1440-light.png` });
	}
	// Another model: no hint.
	await page.getByLabel('Model (optional)').selectOption({ label: 'Not set' });
	await expect(hint).toHaveCount(0);
});

test('the stock-firmware Snapmaker U1 option shows no paxx12 camera hint', async ({ page }) => {
	const { chapterUrl } = await ownerWithBuild(page, 'u1stock');
	await gotoIntegrations(page, chapterUrl);
	await page.getByTestId('add-printer').click();
	await page.getByTestId('option-snapmaker-u1-lan').click();
	await expect(page.getByTestId('printer-form')).toBeVisible();
	await expect(page.getByTestId('pf-camera-u1-hint')).toHaveCount(0);
});
