import Database from 'better-sqlite3';
import { MockSdcp } from '../src/lib/server/printers/mock-sdcp';
import { expect, test } from './fixtures';
import { keepPrintedVisible, ownerWithBuild, plateBlock } from './helpers';
import type { Page } from '@playwright/test';

/**
 * A live linked printer job always has a "Now printing" card on the Overview: a normal card while one
 * of its plate's parts is Printing (the second plate of a split part included), a "job-only" card
 * (no plate status control, no start inputs, "Not this plate" still there) once the plate was logged
 * while the printer kept running. Mock printer only.
 */

const DB = 'data/e2e/tmt.db';
const SLUG = 'harness';
const A = 17;
const B = 18;
const PIECES_A = [0, 1, 2, 3];
const PIECES_B = [4, 5, 6, 7, 8];
const N = 9;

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

interface ViewJson {
	plates: {
		number: number;
		parts: string[];
		runs: number;
		perPartRuns?: boolean;
		partPieces?: Record<string, number[]>;
	}[];
	runs: { plateNumber: number | null; result: string }[];
}
interface JobsJson {
	organizationId: string;
	jobs: {
		id: string;
		fileName: string;
		status: string;
		plateNumber: number | null;
		buildId: string | null;
	}[];
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });
const view = async (page: Page, id: string) =>
	(await (await page.request.get(`/api/builds/${id}/view`)).json()) as ViewJson;
const jobs = async (page: Page, id: string) =>
	(await (await page.request.get(`/api/builds/${id}/printer-jobs`)).json()) as JobsJson;

/** Adds the harness to plate 17 of this build (its other parts stay), as print-split-plate-pieces does. */
function putOnPlateA(buildId: string) {
	const db = new Database(DB);
	try {
		const r = db
			.prepare('select parts from build_plates where build_id = ? and number = ?')
			.get(buildId, A) as { parts: string };
		const parts = JSON.parse(r.parts) as string[];
		if (!parts.includes(SLUG)) parts.push(SLUG);
		db.prepare('update build_plates set parts = ? where build_id = ? and number = ?').run(
			JSON.stringify(parts),
			buildId,
			A
		);
	} finally {
		db.close();
	}
}

/** A build with one enabled mock printer; `split` puts the harness on plates 17 and 18 with pieces assigned. */
async function setup(page: Page, label: string, split: boolean) {
	idle();
	const { buildId } = await ownerWithBuild(page, label);
	if (split) {
		putOnPlateA(buildId);
		const res = await page.request.post(`/api/builds/${buildId}/plates/pieces`, {
			headers: origin(page),
			data: { slug: SLUG, assignment: { [A]: PIECES_A, [B]: PIECES_B } }
		});
		expect(res.ok(), await res.text()).toBe(true);
	}
	const { organizationId } = await jobs(page, buildId);
	const created = await page.request.post('/api/printers', {
		data: {
			organizationId,
			name: 'Split Centauri',
			kind: 'elegoo-sdcp',
			host: '127.0.0.1',
			port: mock.port,
			secrets: { mainboardId: 'ABCDEF' }
		}
	});
	expect(created.ok()).toBe(true);
	return { buildId };
}

/** The mock starts printing; returns the id of the (unlinked) job the supervisor records for it. */
async function startJob(page: Page, buildId: string, file: string) {
	mock.printing(file, 10);
	let id = '';
	await expect
		.poll(
			async () => {
				id = (await jobs(page, buildId)).jobs.find((j) => j.fileName === file)?.id ?? '';
				return id;
			},
			{ timeout: 20_000 }
		)
		.not.toBe('');
	return id;
}

async function link(page: Page, jobId: string, buildId: string, plateNumber: number) {
	const res = await page.request.post(`/api/printers/jobs/${jobId}`, {
		headers: origin(page),
		data: { action: 'link', buildId, plateNumber }
	});
	expect(res.ok(), await res.text()).toBe(true);
}

async function logSuccess(page: Page, buildId: string, plateNumber: number) {
	const res = await page.request.post(`/api/builds/${buildId}/runs`, {
		headers: origin(page),
		data: {
			plateNumber,
			date: new Date().toISOString().slice(0, 10),
			result: 'Success',
			grams: 30,
			hours: 2
		}
	});
	expect(res.ok(), await res.text()).toBe(true);
}

const heading = (n: number) => new RegExp(`Plate ${n}(?!\\d)`);

test("a job on the second plate of a split part is that plate's normal Now printing card", async ({
	page
}) => {
	test.setTimeout(150_000);
	const { buildId } = await setup(page, 'njsplit', true);
	const jobId = await startJob(page, buildId, 'second-plate.gcode');
	await link(page, jobId, buildId, B);

	await page.goto(`/builds/${buildId}`);
	const cards = page.getByTestId('now-card');
	await expect(cards).toHaveCount(1, { timeout: 20_000 });
	const card = cards.first();
	await expect(card).toContainText(heading(B));
	await expect(card).not.toContainText(heading(A));
	await expect(card.getByTestId('now-job-only')).toHaveCount(0);
	await expect(card.getByTestId('printer-live')).toBeVisible({ timeout: 20_000 });
	await expect(card).toContainText(`${PIECES_B.length} of ${N} pieces`);
	await expect(card).not.toContainText(`${PIECES_A.length} of ${N} pieces`);
	// The run sentence (it replaced the "Sent to printer" step) is there while parts are on the printer.
	await expect(card.getByTestId('now-run-line')).toContainText('Started');
	await expect(card.locator('.plate-control')).toBeVisible();

	// Print tab: plate 18's harness row is Printing, plate 17's is not.
	await keepPrintedVisible(page, buildId);
	await page.evaluate((id) => {
		const k = `tmt-ui:${id}`;
		const u = JSON.parse(localStorage.getItem(k) ?? '{}');
		u.group = 'plate';
		localStorage.setItem(k, JSON.stringify(u));
	}, buildId);
	await page.goto(`/builds/${buildId}/print`);
	await page.waitForLoadState('networkidle');
	const harnessRow = (n: number) => plateBlock(page, n).locator(`[data-id="${SLUG}"][data-s]`);
	await expect(harnessRow(B)).toHaveAttribute('data-s', 'Printing');
	await expect(harnessRow(A)).not.toHaveAttribute('data-s', 'Printing');
	idle();
});

test('a plate logged while the printer still runs keeps a job-only card; Not this plate removes it (split plate)', async ({
	page
}) => {
	test.setTimeout(150_000);
	const { buildId } = await setup(page, 'njsplitlog', true);
	const jobId = await startJob(page, buildId, 'second-plate-log.gcode');
	await link(page, jobId, buildId, B);
	await logSuccess(page, buildId, B);
	expect(
		(await view(page, buildId)).runs.filter((r) => r.plateNumber === B && r.result === 'Success')
	).toHaveLength(1);

	await page.goto(`/builds/${buildId}`);
	const cards = page.getByTestId('now-card');
	await expect(cards).toHaveCount(1, { timeout: 20_000 });
	const card = cards.first();
	await expect(card).toContainText(heading(B));
	await expect(card.getByTestId('now-job-only')).toBeVisible();
	await expect(card.getByTestId('printer-live')).toBeVisible({ timeout: 20_000 });
	await expect(card.locator('.plate-control')).toHaveCount(0);
	await expect(card.getByTestId('now-run-line')).toHaveCount(0);
	await expect(card.getByLabel('Started')).toHaveCount(0);

	await card.getByRole('button', { name: 'Not this plate' }).click();
	await expect(page.getByTestId('now-card')).toHaveCount(0, { timeout: 15_000 });
	idle();
});

test('the same on an ordinary plate: logged while the printer runs, job-only card, Not this plate', async ({
	page
}) => {
	test.setTimeout(150_000);
	const { buildId } = await setup(page, 'njplain', false);
	const v = await view(page, buildId);
	const plate = v.plates.find(
		(p) => p.number !== A && p.number !== B && p.parts.length > 0 && p.runs === 1 && !p.perPartRuns
	)!;
	expect(plate).toBeTruthy();
	const jobId = await startJob(page, buildId, 'plain-plate.gcode');
	await link(page, jobId, buildId, plate.number);

	await page.goto(`/builds/${buildId}`);
	const card = page.getByTestId('now-card');
	await expect(card).toHaveCount(1, { timeout: 20_000 });
	await expect(card).toContainText(new RegExp(`Plate ${plate.number}(?!\\d)`));
	await expect(card.getByTestId('now-job-only')).toHaveCount(0);
	await expect(card.getByTestId('printer-live')).toBeVisible({ timeout: 20_000 });
	await expect(card.locator('.plate-control')).toBeVisible();

	await logSuccess(page, buildId, plate.number);
	await expect(card.getByTestId('now-job-only')).toBeVisible({ timeout: 15_000 });
	await expect(page.getByTestId('now-card')).toHaveCount(1);
	await expect(card.getByTestId('printer-live')).toBeVisible();
	await expect(card.locator('.plate-control')).toHaveCount(0);
	await expect(card.getByTestId('now-run-line')).toHaveCount(0);

	await card.getByRole('button', { name: 'Not this plate' }).click();
	await expect(page.getByTestId('now-card')).toHaveCount(0, { timeout: 15_000 });
	idle();
});
