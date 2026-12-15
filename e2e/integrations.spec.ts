import { expect, test } from './fixtures';
import { invite, joinViaInvite, ownerWithBuild, uniqueEmail, SHOTS_ON, shot } from './helpers';
import {
	addManualPrinter,
	gotoPrinterPage,
	gotoPrinters,
	openConnectionSheet,
	openElegooForm,
	openPrinterForm
} from './integrations-helpers';

/**
 * r49 phase 2: adding and editing printers, now on the one Printers place (the chapter's Integrations
 * tab was merged into it: the list, one page per printer, and the add flow at /printers/new). Link printers are saved DISABLED and never tested: the suite
 * runs on a self-hosted server with real DNS, and a link is a made-up name that must never be
 * looked up or dialled. The hosted-site rendering (disabled cards, hosted note, Spoolman card)
 * follows `available` and `hosted` from the options; it is unit-tested in
 * src/lib/printers/integrations-view.test.ts because one e2e server runs in one mode.
 */
const LINK = 'https://shared-e2eintegr12345678.octoeverywhere.com';

const CARDS = [
	'elegoo-lan',
	'klipper-lan',
	'snapmaker-u1-lan',
	'centauri-cosmos-lan',
	'octoprint-lan',
	'bambu-lan',
	'octoeverywhere',
	'manual'
];

test('the chooser renders every option from the options endpoint with its two labels', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const { chapterUrl } = await ownerWithBuild(page, 'ig-chooser');
	const opts = (await (await page.request.get('/api/printers/options')).json()) as {
		hosted: boolean;
		connectionOptions: {
			key: string;
			group: string;
			hosted: boolean;
			verifiedOnHardware: boolean;
			available: boolean;
		}[];
	};
	await gotoPrinters(page, chapterUrl);
	// No printers yet: the empty state leads to the add page; no hosted note on a self-hosted server.
	await expect(page.getByTestId('printers-empty')).toBeVisible();
	await page.getByTestId('add-printer').click();
	await expect(page).toHaveURL(/\/printers\/new$/);
	await expect(page.getByTestId('hosted-note')).toHaveCount(0);
	const chooser = page.getByTestId('printer-chooser');
	await expect(chooser).toBeVisible();
	await expect(chooser.getByRole('heading', { level: 3 })).toHaveText([
		'On your network',
		'Through OctoEverywhere',
		'Not connected'
	]);
	for (const id of CARDS) await expect(page.getByTestId(`option-${id}`)).toBeVisible();
	await expect(chooser.locator('button[data-testid^="option-"]')).toHaveCount(CARDS.length);

	// One quiet "Experimental" tag, exactly on the two LAN options that are not verified.
	const experimental = opts.connectionOptions
		.filter((o) => o.group === 'lan' && !o.verifiedOnHardware)
		.map((o) => o.key);
	expect(experimental.sort()).toEqual(['bambu-lan', 'octoprint-lan']);
	await expect(chooser.getByTestId('experimental-tag')).toHaveCount(2);
	// The Snapmaker U1, Klipper and the Centauri Carbon (COSMOS) have been run on real printers: no tag.
	for (const id of ['snapmaker-u1-lan', 'klipper-lan', 'centauri-cosmos-lan']) {
		await expect(page.getByTestId(`option-${id}`).getByTestId('experimental-tag')).toHaveCount(0);
	}
	for (const id of CARDS) {
		const row = page.getByTestId(`option-${id}`);
		await expect(row.getByTestId('experimental-tag')).toHaveCount(
			experimental.includes(id) ? 1 : 0
		);
		await expect(row).toBeEnabled();
		// no per-option labels any more
		await expect(row.getByTestId('hosted-label')).toHaveCount(0);
		await expect(row.getByTestId('verified-label')).toHaveCount(0);
	}
	// One note with the issues link.
	await expect(chooser.getByTestId('experimental-note')).toHaveCount(1);
	await expect(chooser.getByTestId('experimental-note')).toContainText(
		'Options marked Experimental have not been run on real printers yet. If you try one, tell us how it went.'
	);
	await expect(chooser.getByTestId('issues-link')).toHaveAttribute(
		'href',
		/^https:\/\/github\.com\/.+\/issues\/new\?template=printer-report\.yml$/
	);
	// Short descriptions.
	await expect(page.getByTestId('option-elegoo-lan')).toContainText('Live status and camera');
	await expect(page.getByTestId('option-bambu-lan')).toContainText('Live status, no camera');
	await expect(page.getByTestId('option-octoeverywhere')).toContainText(
		'For Elegoo, Klipper or OctoPrint, from anywhere'
	);
	await expect(page.getByTestId('option-manual')).toContainText('A name only, for logging by hand');
	// Compact two-line rows (name over its short description): 44 px minimum, at most 64 px on any width.
	const heights = async () =>
		Promise.all(
			CARDS.map(async (id) => (await page.getByTestId(`option-${id}`).boundingBox())!.height)
		);
	for (const h of await heights()) {
		expect(h).toBeGreaterThanOrEqual(44);
		expect(h).toBeLessThanOrEqual(64);
	}
	await shot(page, 'r49-shots-integrations/chooser-390-light.png', { fullPage: true });
	await page.setViewportSize({ width: 1440, height: 900 });
	for (const h of await heights()) {
		expect(h).toBeGreaterThanOrEqual(44);
		expect(h).toBeLessThanOrEqual(64);
	}
	// The whole chooser fits a 1080 px desktop screen (it was 900 px with the one-line rows; the
	// two-line rows of the merged Printers place make it about 995 px).
	const box = (await chooser.boundingBox())!;
	expect(box.y + box.height).toBeLessThanOrEqual(1080);
	await shot(page, 'r49-shots-integrations/chooser-1440-light.png', { fullPage: true });
	await page.setViewportSize({ width: 390, height: 844 });
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	// The back link leads to the list.
	await page.getByRole('link', { name: 'Printers', exact: true }).last().click();
	await expect(page).toHaveURL(/\/printers$/);
});

test('choosing an option shows only its fields and its setup steps', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const { chapterUrl } = await ownerWithBuild(page, 'ig-forms');
	const has = async (...ids: string[]) => {
		for (const id of ids) await expect(page.getByTestId(id), id).toHaveCount(1);
	};
	const hasNot = async (...ids: string[]) => {
		for (const id of ids) await expect(page.getByTestId(id), id).toHaveCount(0);
	};
	const steps = async (guide: RegExp) => {
		const n = await page.getByTestId('pf-steps').locator('li').count();
		expect(n).toBeGreaterThanOrEqual(3);
		expect(n).toBeLessThanOrEqual(5);
		await expect(page.getByTestId('pf-guide')).toHaveAttribute(
			'href',
			/^https:\/\/github\.com\/.+\/docs\/guides\/printers\.md#/
		);
		await expect(page.getByTestId('pf-guide')).toHaveAttribute('href', guide);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
			390
		);
	};
	const open = (id: string) => openPrinterForm(page, chapterUrl, id);
	// Cancel on the form goes back to the kind chooser of the same page.
	const cancel = async () => {
		await page.getByTestId('printer-form').getByRole('button', { name: 'Cancel' }).click();
		await expect(page.getByTestId('printer-chooser')).toBeVisible();
	};

	await open('elegoo-lan');
	await has('pf-host', 'pf-port', 'pf-mainboardId', 'pf-discover', 'pf-test', 'pf-camera-url');
	await hasNot('pf-shareLink', 'pf-kind', 'pf-link-type', 'pf-apiKey', 'pf-accessCode');
	await steps(/#elegoo-sdcp$/);
	await shot(page, 'r49-shots-integrations/form-elegoo-390-light.png', { fullPage: true });
	await cancel();

	await open('klipper-lan');
	await has('pf-host', 'pf-port', 'pf-apiKey', 'pf-camera-url');
	await hasNot('pf-shareLink', 'pf-mainboardId', 'pf-discover', 'pf-accessCode');
	await expect(page.getByTestId('pf-apiKey')).not.toHaveAttribute('required', '');
	await steps(/#klipper-moonraker$/);
	await shot(page, 'r49-shots-integrations/form-klipper-390-light.png', { fullPage: true });
	await cancel();

	await open('snapmaker-u1-lan');
	await has('pf-host', 'pf-port', 'pf-apiKey', 'pf-camera-url');
	await hasNot('pf-shareLink', 'pf-mainboardId', 'pf-discover', 'pf-accessCode');
	await expect(page.getByTestId('pf-apiKey')).not.toHaveAttribute('required', '');
	await expect(page.getByLabel('Model (optional)').locator('option:checked')).toHaveText('U1');
	await steps(/#snapmaker-u1$/);
	await cancel();

	await open('octoprint-lan');
	await has('pf-host', 'pf-port', 'pf-apiKey');
	await expect(page.getByTestId('pf-apiKey')).toHaveAttribute('required', '');
	await hasNot('pf-shareLink', 'pf-discover');
	await steps(/#octoprint$/);
	await shot(page, 'r49-shots-integrations/form-octoprint-390-light.png', { fullPage: true });
	await cancel();

	await open('bambu-lan');
	await has('pf-host', 'pf-accessCode', 'pf-serial', 'pf-camera-unsupported');
	await hasNot('pf-camera-url', 'pf-shareLink', 'pf-apiKey', 'pf-discover', 'pf-link-type');
	await steps(/#bambu-lab-lan-mode$/);
	await shot(page, 'r49-shots-integrations/form-bambu-390-light.png', { fullPage: true });
	await cancel();

	// OctoEverywhere: one card, a "Printer type" select inside, no address or port.
	await open('octoeverywhere');
	const type = page.getByTestId('pf-link-type');
	await expect(type.locator('option')).toHaveText(['Elegoo', 'Klipper', 'OctoPrint']);
	await has('pf-shareLink', 'pf-camera-via-link');
	await hasNot('pf-host', 'pf-port', 'pf-camera-url', 'pf-discover', 'pf-apiKey', 'pf-mainboardId');
	await expect(page.getByTestId('pf-shareLink')).toHaveAttribute('required', '');
	await steps(/#through-an-octoeverywhere-shared-link$/);
	await shot(page, 'r49-shots-integrations/form-octoeverywhere-elegoo-390-light.png', {
		fullPage: true
	});
	await hasNot('pf-experimental'); // Elegoo has been run on a real printer
	await type.selectOption({ label: 'Klipper' });
	await has('pf-shareLink', 'pf-apiKey');
	await hasNot('pf-experimental'); // Klipper through a link has been run on a real printer
	await expect(page.getByTestId('pf-apiKey')).not.toHaveAttribute('required', '');
	await steps(/#klipper-moonraker-through-an-octoeverywhere-shared-link$/);
	await shot(page, 'r49-shots-integrations/form-octoeverywhere-klipper-390-light.png', {
		fullPage: true
	});
	await type.selectOption({ label: 'OctoPrint' });
	await has('pf-experimental');
	await expect(page.getByTestId('pf-experimental')).toContainText('Experimental');
	await expect(page.getByTestId('pf-experimental').getByRole('link')).toHaveAttribute(
		'href',
		/\/issues\/new\?template=printer-report\.yml$/
	);
	await expect(page.getByTestId('pf-apiKey')).toHaveAttribute('required', '');
	await steps(/#octoprint-through-an-octoeverywhere-shared-link$/);
	await hasNot('pf-host');
	await cancel();

	await open('manual');
	await hasNot(
		'pf-host',
		'pf-port',
		'pf-test',
		'pf-camera',
		'pf-shareLink',
		'pf-apiKey',
		'pf-kind',
		'pf-enabled'
	);
	await expect(page.getByLabel('Model (optional)')).toBeVisible();
	await steps(/#a-printer-that-is-not-connected$/);
	await shot(page, 'r49-shots-integrations/form-manual-390-light.png', { fullPage: true });
	await cancel();
});

test('a link printer of each type and a manual printer are created through the UI', async ({
	page
}) => {
	test.setTimeout(120_000);
	await page.setViewportSize({ width: 390, height: 844 });
	const { chapterUrl } = await ownerWithBuild(page, 'ig-create');
	await gotoPrinters(page, chapterUrl);

	// Automatic logging needs a connected printer: until then, one muted line.
	await expect(page.getByTestId('autolog-hint')).toBeVisible();
	await expect(page.getByTestId('autolog')).toHaveCount(0);

	// Manual printer: a name is enough; the new printer's own page opens.
	await addManualPrinter(page, chapterUrl, 'Garage printer');
	await expect(page.getByTestId('row-connection')).toHaveText('Not connected');
	await expect(page.getByTestId('row-state')).toHaveText('Logged by hand');
	await expect(page.getByTestId('toggle-printer')).toHaveCount(0);
	await gotoPrinters(page, chapterUrl);
	await expect(page.getByTestId('autolog-hint')).toBeVisible(); // still no connected printer

	// One link printer per type, saved disabled (never dialled).
	for (const [type, name, key] of [
		['Elegoo', 'Link Elegoo', ''],
		['Klipper', 'Link Klipper', 'KEY'],
		['OctoPrint', 'Link OctoPrint', 'KEY']
	]) {
		await openPrinterForm(page, chapterUrl, 'octoeverywhere');
		await page.getByTestId('pf-link-type').selectOption({ label: type });
		await page.getByLabel('Name', { exact: true }).fill(name);
		await page.getByTestId('pf-shareLink').fill(LINK);
		if (key) await page.getByTestId('pf-apiKey').fill(key);
		await page.getByTestId('pf-enabled').uncheck();
		await page.getByTestId('pf-save').click();
		await expect(page).toHaveURL(/\/printers\/[^/]+$/);
		await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
		await expect(page.getByTestId('row-connection')).toContainText(`${type} · OctoEverywhere link`);
		await expect(page.getByTestId('row-state')).toHaveText('Monitoring stopped');
	}
	await gotoPrinters(page, chapterUrl);
	await expect(page.getByTestId('printer-card')).toHaveCount(4);
	// A connected printer exists now: the setting appears.
	await expect(page.getByTestId('autolog')).toBeVisible();
	await expect(page.getByTestId('autolog-hint')).toHaveCount(0);

	// Secrets are never rendered back or returned.
	const org = (
		(await (await page.request.get('/api/auth/organization/list')).json()) as {
			id: string;
			metadata?: { personal?: boolean };
		}[]
	).find((o) => !o.metadata?.personal)!.id;
	const raw = await (await page.request.get(`/api/printers?org=${org}`)).text();
	expect(raw).not.toMatch(/shared-|octoeverywhere\.com|KEY/);
	await gotoPrinterPage(page, chapterUrl, 'Link Elegoo');
	const sheet = await openConnectionSheet(page);
	await expect(page.getByTestId('pf-shareLink')).toHaveValue('');
	await expect(page.getByTestId('pf-shareLink')).toHaveAttribute('placeholder', /Saved/);
	await expect(page.getByTestId('pf-link-type')).toHaveCount(0); // the printer type is fixed once saved
	expect(await page.content()).not.toContain('e2eintegr');
	await sheet.getByRole('button', { name: 'Cancel' }).click();
	await expect(sheet).toBeHidden();

	// The list: one card per printer, each leading to its own page; the manual printer is neutral.
	await gotoPrinters(page, chapterUrl);
	await expect(page.getByTestId('printer-card')).toHaveCount(4);
	await expect(page.getByTestId('add-printer')).toHaveCount(1);
	await expect(page.getByTestId('printer-form')).toHaveCount(0);
	for (const gone of ['printer-manage', 'printers-manage', 'team-integrations'])
		await expect(page.getByTestId(gone), gone).toHaveCount(0);
	const manual = page.getByTestId('printer-card').filter({ hasText: 'Garage printer' });
	await expect(manual.getByTestId('printer-state')).toHaveText('Not connected');
	await expect(manual.getByTestId('printer-manual')).toBeVisible();
	await expect(manual.getByTestId('printer-progress')).toHaveCount(0);
	await expect(manual).not.toContainText(/offline|connecting/i);
	await expect(manual.getByTestId('printer-state')).toHaveClass(/ds-state--todo/);
	await expect(manual.getByTestId('printer-state')).not.toHaveClass(/ds-state--(bad|warn)/);
	await expect(manual.getByTestId('printer-schedule')).toHaveAttribute(
		'href',
		/\/teams\/[^/]+\/printers\/[^/]+$/
	);
	await expect(manual.getByTestId('printer-schedule')).toContainText('Prints and settings');

	// Remove through the shared dialog, from the printer's page; it goes back to the list.
	await manual.getByTestId('printer-link').click();
	await page.getByTestId('remove-printer').click();
	await page.getByTestId('ask-confirm').click();
	await expect(page).toHaveURL(/\/printers$/);
	await expect(page.getByTestId('printer-card')).toHaveCount(3);
});

test('an Elegoo printer is switched to Centauri Carbon (COSMOS) and keeps its identity', async ({
	page
}) => {
	test.setTimeout(90_000);
	const shots = 'r49-shots-integrations';
	await page.setViewportSize({ width: 390, height: 844 });
	const { chapterUrl } = await ownerWithBuild(page, 'ig-switch');
	await openElegooForm(page, chapterUrl);
	await page.getByLabel('Name', { exact: true }).fill('Shop Centauri');
	await page.getByTestId('pf-host').fill('127.0.0.1');
	await page.getByTestId('pf-port').fill('3030');
	await page.getByLabel('Model (optional)').selectOption({ label: 'Centauri Carbon' });
	await page.getByTestId('pf-enabled').uncheck(); // saved paused: never dialled
	await page.getByTestId('pf-save').click();
	await expect(page).toHaveURL(/\/printers\/[^/]+$/);
	const connection = page.getByTestId('row-connection');
	await expect(connection).toHaveText('Elegoo · on your network');
	const orgs = (await (await page.request.get('/api/auth/organization/list')).json()) as {
		id: string;
	}[];
	type Listed = { id: string; name: string; port: number | null; identifiers: object };
	const list = async () => {
		for (const o of orgs) {
			const j = (await (await page.request.get(`/api/printers?org=${o.id}`)).json()) as {
				printers?: Listed[];
			};
			const p = j.printers?.find((x) => x.name === 'Shop Centauri');
			if (p) return p;
		}
		throw new Error('printer not listed');
	};
	const before = await list();
	expect(before.port).toBe(3030);

	// The type can only change on purpose: a button first, then a list, then a plain warning.
	await openConnectionSheet(page);
	await expect(page.getByTestId('pf-switch-type')).toHaveCount(0);
	await expect(page.getByTestId('pf-type-now')).toHaveText('Elegoo · on your network');
	await page.getByTestId('pf-switch-start').click();
	await expect(page.getByTestId('pf-switch-note')).toHaveCount(0);
	await page.getByTestId('pf-switch-type').selectOption({ label: 'Centauri Carbon (COSMOS)' });
	await expect(page.getByTestId('pf-switch-note')).toContainText(
		'Enter the connection details again'
	);
	await expect(page.getByTestId('pf-switch-note')).toContainText(
		'keeps its name, print history, plate links and Spoolman choice'
	);
	await expect(page.getByTestId('pf-switch-experimental')).toHaveCount(0); // COSMOS has been run on a real printer
	await page.getByTestId('pf-switch-type').selectOption({ label: 'OctoPrint' });
	await expect(page.getByTestId('pf-switch-experimental')).toBeVisible();
	await page.getByTestId('pf-switch-type').selectOption({ label: 'Centauri Carbon (COSMOS)' });
	await expect(page.getByTestId('pf-steps')).toContainText('COSMOS');
	await expect(page.getByTestId('pf-port')).toHaveValue(''); // the SDCP port is not carried over
	await expect(page.getByTestId('pf-port')).toHaveAttribute('placeholder', '7125');
	await expect(page.getByTestId('pf-mainboardId')).toHaveCount(0);
	await expect(page.getByTestId('pf-discover')).toHaveCount(0);
	if (SHOTS_ON) {
		await shot(page, `${shots}/edit-switch-390-light.png`, { fullPage: true });
		await page.setViewportSize({ width: 1440, height: 900 });
		await shot(page, `${shots}/edit-switch-1440-light.png`, { fullPage: true });
		await page.setViewportSize({ width: 390, height: 844 });
	}
	// Undo, then do it for real.
	await page.getByTestId('pf-switch-undo').click();
	await expect(page.getByTestId('pf-type-now')).toHaveText('Elegoo · on your network');
	await expect(page.getByTestId('pf-port')).toHaveValue('3030');
	await page.getByTestId('pf-switch-start').click();
	await page.getByTestId('pf-switch-type').selectOption({ label: 'Centauri Carbon (COSMOS)' });
	await page.getByTestId('pf-save').click();
	await expect(page.getByTestId('connection-sheet')).toBeHidden();
	await expect(connection).toHaveText('Centauri Carbon (COSMOS) · on your network');
	const after = await list();
	expect(after.id).toBe(before.id);
	expect(after.port).toBeNull();
	expect(after.identifiers).toEqual({ profile: 'centauri-carbon-cosmos' });
	await openConnectionSheet(page);
	await expect(page.getByTestId('pf-type-now')).toHaveText(
		'Centauri Carbon (COSMOS) · on your network'
	);
	await expect(page.getByLabel('Model (optional)').locator('option:checked')).toHaveText(
		'Centauri Carbon'
	);
	// "Not connected" is offered too: details dropped, the printer kept; and back to a connection.
	await page.getByTestId('pf-switch-start').click();
	await expect(page.getByTestId('pf-switch-type').locator('option')).toContainText([
		'Elegoo on your network',
		'Not connected'
	]);
	await page.getByTestId('pf-switch-type').selectOption({ label: 'Not connected' });
	await expect(page.getByTestId('pf-switch-text')).toContainText('will no longer be contacted');
	await expect(page.getByTestId('pf-host')).toHaveCount(0);
	if (SHOTS_ON) {
		await shot(page, `${shots}/switch-not-connected-390-light.png`, { fullPage: true });
		await page.setViewportSize({ width: 1440, height: 900 });
		await shot(page, `${shots}/switch-not-connected-1440-light.png`, { fullPage: true });
		await page.setViewportSize({ width: 390, height: 844 });
	}
	await page.getByTestId('pf-save').click();
	await expect(page.getByTestId('connection-sheet')).toBeHidden();
	await expect(connection).toHaveText('Not connected');
	expect((await list()).id).toBe(before.id);
	await openConnectionSheet(page);
	await page.getByTestId('pf-switch-start').click();
	await page.getByTestId('pf-switch-type').selectOption({ label: 'Centauri Carbon (COSMOS)' });
	await page.getByTestId('pf-host').fill('127.0.0.1');
	await page.getByTestId('pf-enabled').uncheck();
	await page.getByTestId('pf-save').click();
	await expect(connection).toHaveText('Centauri Carbon (COSMOS) · on your network');
	expect((await list()).id).toBe(before.id);
});

test('an OctoEverywhere link printer switches to another link type and reuses its saved link', async ({
	page
}) => {
	test.setTimeout(90_000);
	const shots = 'r49-shots-integrations';
	await page.setViewportSize({ width: 390, height: 844 });
	const { chapterUrl } = await ownerWithBuild(page, 'ig-linkswitch');
	await openPrinterForm(page, chapterUrl, 'octoeverywhere');
	await page.getByTestId('pf-link-type').selectOption({ label: 'Elegoo' });
	await page.getByLabel('Name', { exact: true }).fill('Link Centauri');
	await page.getByTestId('pf-shareLink').fill(LINK);
	await page.getByTestId('pf-enabled').uncheck(); // never dialled
	await page.getByTestId('pf-save').click();
	await expect(page).toHaveURL(/\/printers\/[^/]+$/);
	const connection = page.getByTestId('row-connection');
	await expect(connection).toHaveText('Elegoo · OctoEverywhere link');

	await openConnectionSheet(page);
	await page.getByTestId('pf-switch-start').click();
	await page.getByTestId('pf-switch-type').selectOption({ label: 'OctoEverywhere link (Klipper)' });
	await expect(page.getByTestId('pf-switch-text')).toContainText(
		'the saved OctoEverywhere link is reused unless you paste a new one'
	);
	await expect(page.getByTestId('pf-shareLink')).toHaveAttribute(
		'placeholder',
		/Saved link is reused/
	);
	await expect(page.getByTestId('pf-shareLink')).not.toHaveAttribute('required', '');
	if (SHOTS_ON) {
		await shot(page, `${shots}/switch-link-390-light.png`, { fullPage: true });
		await page.setViewportSize({ width: 1440, height: 900 });
		await shot(page, `${shots}/switch-link-1440-light.png`, { fullPage: true });
		await page.setViewportSize({ width: 390, height: 844 });
	}
	await page.getByTestId('pf-save').click();
	await expect(page.getByTestId('connection-sheet')).toBeHidden();
	await expect(connection).toHaveText('Klipper · OctoEverywhere link');
	// the link was kept (the form still says "Saved"), and never sent back
	const sheet = await openConnectionSheet(page);
	await expect(page.getByTestId('pf-shareLink')).toHaveAttribute('placeholder', /Saved/);
	await expect(page.getByTestId('pf-shareLink')).toHaveValue('');
	expect(await page.content()).not.toContain('e2eintegr');
	await sheet.getByRole('button', { name: 'Cancel' }).click();
	await expect(sheet).toBeHidden();
});

test('a Snapmaker U1 is added, listed and edited as the U1, not as generic Klipper', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const { chapterUrl } = await ownerWithBuild(page, 'ig-u1');
	await openPrinterForm(page, chapterUrl, 'snapmaker-u1-lan');
	await expect(page.getByTestId('pf-steps')).toContainText('Stock firmware works');
	await page.getByLabel('Name', { exact: true }).fill('Bench U1');
	await page.getByTestId('pf-host').fill('127.0.0.1');
	// Saved disabled: never dialled.
	await page.getByTestId('pf-enabled').uncheck();
	await page.getByTestId('pf-save').click();
	await expect(page).toHaveURL(/\/printers\/[^/]+$/);
	await expect(page.getByTestId('row-connection')).toHaveText('Snapmaker U1 · on your network');
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	const sheet = await openConnectionSheet(page);
	await expect(page.getByTestId('pf-steps')).toContainText('Stock firmware works');
	await expect(page.getByLabel('Model (optional)').locator('option:checked')).toHaveText('U1');
	await sheet.getByRole('button', { name: 'Cancel' }).click();
	await expect(sheet).toBeHidden();
});

test('a viewer sees the printers but no add, edit or remove controls', async ({
	page,
	browser
}) => {
	test.setTimeout(120_000);
	const { chapterUrl } = await ownerWithBuild(page, 'ig-viewer');
	await addManualPrinter(page, chapterUrl, 'Garage printer');
	await page.goto(chapterUrl);
	const viewerEmail = uniqueEmail('ig-viewer');
	const link = await invite(page, viewerEmail, 'viewer');
	const { context, page: v } = await joinViaInvite(browser, link, 'Vera Viewer', viewerEmail);
	await v.goto(`${new URL(chapterUrl).pathname}/printers`);
	await expect(v.getByTestId('printer-card')).toHaveCount(1);
	await expect(v.getByTestId('printer-card')).toContainText('Garage printer');
	for (const id of ['add-printer', 'printer-manage', 'printers-manage', 'team-integrations'])
		await expect(v.getByTestId(id), id).toHaveCount(0);
	// The printer's own page shows its settings as values only.
	await v.getByTestId('printer-link').click();
	await expect(v.getByTestId('printer-settings')).toContainText(
		'Only chapter owners and editors can change these.'
	);
	for (const id of [
		'schedule-open',
		'prefs-open',
		'edit-printer',
		'remove-printer',
		'toggle-printer'
	])
		await expect(v.getByTestId(id), id).toHaveCount(0);
	await context.close();
});

test('the Printers list: empty state leads to the add page; viewers are told to ask', async ({
	page,
	browser
}) => {
	test.setTimeout(120_000);
	await page.setViewportSize({ width: 390, height: 844 });
	const { chapterUrl } = await ownerWithBuild(page, 'ig-empty');
	await page.goto(`${chapterUrl}/printers`);
	await expect(page.getByTestId('printers-empty')).toContainText('No printers yet');
	await expect(page.getByTestId('add-printer')).toHaveText('Add a printer');
	await expect(page.getByTestId('add-printer')).toHaveAttribute('href', /\/printers\/new$/);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	await shot(page, 'r49-shots-integrations/printers-empty-390-light.png', { fullPage: true });
	await page.goto(chapterUrl);
	const viewerEmail = uniqueEmail('ig-empty');
	const link = await invite(page, viewerEmail, 'viewer');
	const { context, page: v } = await joinViaInvite(browser, link, 'Vera', viewerEmail);
	await v.goto(`${new URL(chapterUrl).pathname}/printers`);
	await expect(v.getByTestId('printers-empty')).toContainText('Ask an owner or editor');
	await expect(v.getByTestId('add-printer')).toHaveCount(0);
	await context.close();
});

test('the Spoolman sheet: steps, address field, how weights are kept; no overflow at 390', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const { chapterUrl } = await ownerWithBuild(page, 'ig-spoolman');
	await gotoPrinters(page, chapterUrl);
	const line = page.getByTestId('team-spoolman');
	await expect(page.getByTestId('spoolman-state')).toHaveText('Not set up');
	await line.click();
	const sheet = page.getByTestId('spoolman-sheet');
	await expect(sheet).toBeVisible();
	await expect(sheet.getByTestId('spoolman-description')).toContainText('Spoolman');
	await sheet.getByTestId('spoolman-steps').locator('summary').click();
	await expect(sheet.getByTestId('spoolman-steps').locator('li')).toHaveCount(3);
	await expect(sheet.getByTestId('spoolman-guide')).toHaveAttribute(
		'href',
		/printers\.md#spoolman-and-automatic-logging$/
	);
	await expect(sheet.getByTestId('spoolman-url')).toBeVisible();
	await expect(sheet.getByTestId('spoolman-deduct')).toBeDisabled();
	await expect(page.getByTestId('integrations-unavailable')).toHaveCount(0);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	await shot(page, 'r49-shots-integrations/spoolman-390-light.png', { fullPage: true });
});
