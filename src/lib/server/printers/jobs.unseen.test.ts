import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { printerFromCatalog } from '#lib/printers/printer.ts';
import { catalogPrinter } from '#lib/printers/catalog.ts';
import type { PrinterStatus } from '#lib/printers/status.ts';
import { openDb, runMigrations, type Db } from '../db';
import {
	activity,
	builds,
	member,
	organization,
	printRuns,
	printerJobs,
	templates,
	user
} from '../db/schema';
import { createBuild } from '../builds/create';
import { setOrgSettings } from '../org-settings';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { buildJobs, confirmJob, processStatus, teamJobs, UNSEEN_GAP_MS } from './jobs';
import { createPrinter, updatePrinter } from './store';

let db: Db;
let buildId: string;
let printerId: string;
const T0 = new Date('2026-11-03T10:00:00Z');
const at = (min: number) => new Date(T0.getTime() + min * 60_000);
const FILE = 'Plate 1 - Handle Left.gcode';
const printing = (file: string, progress: number, elapsedSec: number): PrinterStatus => ({
	state: 'printing',
	progress,
	fileName: file,
	elapsedSec,
	remainingSec: 3000,
	layer: 10,
	totalLayers: 100
});
const jobs = () => db.select().from(printerJobs).all();
const setMonitoring = (enabled: boolean) => updatePrinter(db, printerId, 'org1', { enabled });

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	db.insert(user).values({ id: 'owner', name: 'Olive', email: 'o@example.test' }).run();
	db.insert(organization)
		.values({ id: 'org1', name: 'Chapter', slug: 'chapter', createdAt: new Date() })
		.run();
	db.insert(member)
		.values({
			id: 'm1',
			organizationId: 'org1',
			userId: 'owner',
			role: 'owner',
			createdAt: new Date()
		})
		.run();
	const templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	buildId = createBuild(
		db,
		{ organizationId: 'org1', templateId, designId: null, name: 'Columbus' },
		'owner'
	);
	db.update(builds)
		.set({ printer: printerFromCatalog(catalogPrinter('elegoo-centauri-carbon')!, 1) })
		.where(eq(builds.id, buildId))
		.run();
	printerId = createPrinter(db, 'org1', 'owner', {
		name: 'Shop Centauri',
		kind: 'elegoo-sdcp',
		host: '127.0.0.1',
		catalogId: 'elegoo-centauri-carbon'
	}).id;
});

describe('a print that ends while monitoring is stopped', () => {
	it('is closed as "unseen" on resume, never logged, and asks the maker', () => {
		setOrgSettings(db, 'org1', { autoLogPrints: true });
		processStatus(db, printerId, printing(FILE, 40, 1800), at(30));
		setMonitoring(false);
		// The stamp is not a finish time.
		expect(buildJobs(db, buildId, 'org1')[0].finishedAt).toBeNull();
		setMonitoring(true);
		processStatus(db, printerId, { state: 'idle', progress: null }, at(300));
		const [j] = jobs();
		expect(j.status).toBe('unseen');
		expect(j.runId).toBeNull();
		expect(db.select().from(printRuns).all()).toHaveLength(0);
		const [view] = buildJobs(db, buildId, 'org1');
		expect(view).toMatchObject({ status: 'unseen', pendingConfirm: true });
		expect(teamJobs(db, 'org1')[0].pendingConfirm).toBe(true);
		const act = db.select().from(activity).where(eq(activity.kind, 'printer.job.done')).get()!;
		expect(act.payload).toMatchObject({ result: 'unseen', auto: false });
	});

	it('a different file on resume: the old job is unseen, a new one starts', () => {
		processStatus(db, printerId, printing(FILE, 40, 1800), at(30));
		setMonitoring(false);
		setMonitoring(true);
		processStatus(db, printerId, printing('Plate 2 - Handle Right.gcode', 5, 300), at(300));
		const all = jobs();
		expect(all).toHaveLength(2);
		expect(all.find((j) => j.fileName === FILE)!.status).toBe('unseen');
		expect(all.find((j) => j.fileName !== FILE)!.status).toBe('printing');
	});

	it('the same file still printing on resume: the job continues', () => {
		processStatus(db, printerId, printing(FILE, 40, 1800), at(30));
		setMonitoring(false);
		setMonitoring(true);
		processStatus(db, printerId, printing(FILE, 60, 2700), at(45));
		const [j] = jobs();
		expect(j).toMatchObject({ status: 'printing', progress: 60, finishedAt: null });
		// A later stop-free end is judged as usual.
		processStatus(db, printerId, { state: 'idle', progress: null }, at(60));
		expect(jobs()[0].status).toBe('cancelled');
	});

	it('a print that ends while watched below 98 percent stays cancelled', () => {
		processStatus(db, printerId, printing(FILE, 40, 1800), at(30));
		processStatus(db, printerId, { state: 'idle', progress: null }, at(60));
		expect(jobs()[0].status).toBe('cancelled');
	});

	it('a failed state reported on resume is believed', () => {
		processStatus(db, printerId, printing(FILE, 40, 1800), at(30));
		setMonitoring(false);
		setMonitoring(true);
		processStatus(db, printerId, { state: 'failed', progress: 40, fileName: FILE }, at(90));
		expect(jobs()[0].status).toBe('failed');
	});

	it('logging an unseen job invents no hours, and uses the ones the maker sends', () => {
		processStatus(db, printerId, printing(FILE, 40, 1800), at(30));
		setMonitoring(false);
		setMonitoring(true);
		processStatus(db, printerId, { state: 'idle', progress: null }, at(600));
		const [j] = jobs();
		confirmJob(db, j.id, 'org1', 'owner', { result: 'Success' });
		expect(db.select().from(printRuns).get()!.hours).toBeNull();

		processStatus(db, printerId, printing(FILE, 40, 1800), at(700));
		setMonitoring(false);
		setMonitoring(true);
		processStatus(db, printerId, { state: 'idle', progress: null }, at(1300));
		const second = jobs().find((x) => x.status === 'unseen' && !x.runId)!;
		confirmJob(db, second.id, 'org1', 'owner', { result: 'Success', hours: 2.5 });
		expect(
			db
				.select()
				.from(printRuns)
				.all()
				.map((r) => r.hours)
		).toContain(2.5);
	});
});

describe('a print that ends during a long gap in seeing the printer', () => {
	const idle: PrinterStatus = { state: 'idle', progress: null };
	// The last status was seen at minute 30; the next one arrives `gapMin` minutes later.
	const afterGap = (gapMin: number, s: PrinterStatus) =>
		processStatus(db, printerId, s, at(30 + gapMin), at(30));
	const gapMin = UNSEEN_GAP_MS / 60_000;

	it('idle below 98 percent after a long gap is "unseen" and asks the maker', () => {
		setOrgSettings(db, 'org1', { autoLogPrints: true });
		processStatus(db, printerId, printing(FILE, 40, 1800), at(30));
		afterGap(gapMin, idle);
		const [j] = jobs();
		expect(j.status).toBe('unseen');
		expect(j.runId).toBeNull();
		expect(db.select().from(printRuns).all()).toHaveLength(0);
		expect(buildJobs(db, buildId, 'org1')[0]).toMatchObject({
			status: 'unseen',
			pendingConfirm: true
		});
		const act = db.select().from(activity).where(eq(activity.kind, 'printer.job.done')).get()!;
		expect(act.payload).toMatchObject({ result: 'unseen', auto: false });
	});

	it('a different file after a long gap: the old job is unseen, a new one starts', () => {
		processStatus(db, printerId, printing(FILE, 40, 1800), at(30));
		afterGap(300, printing('Plate 2 - Handle Right.gcode', 5, 300));
		const all = jobs();
		expect(all).toHaveLength(2);
		expect(all.find((j) => j.fileName === FILE)!.status).toBe('unseen');
		expect(all.find((j) => j.fileName !== FILE)!.status).toBe('printing');
	});

	it('a shorter gap keeps "cancelled"', () => {
		processStatus(db, printerId, printing(FILE, 40, 1800), at(30));
		afterGap(gapMin - 1, idle);
		expect(jobs()[0].status).toBe('cancelled');
	});

	it('no known previous time keeps "cancelled"', () => {
		processStatus(db, printerId, printing(FILE, 40, 1800), at(30));
		processStatus(db, printerId, idle, at(600));
		expect(jobs()[0].status).toBe('cancelled');
	});

	it('the same file still printing after a long gap continues', () => {
		processStatus(db, printerId, printing(FILE, 40, 1800), at(30));
		afterGap(300, printing(FILE, 80, 5400));
		expect(jobs()).toHaveLength(1);
		expect(jobs()[0]).toMatchObject({ status: 'printing', progress: 80 });
	});

	it('idle at 98 percent or more after a long gap is still "done"', () => {
		processStatus(db, printerId, printing(FILE, 99, 5400), at(30));
		afterGap(300, idle);
		expect(jobs()[0].status).toBe('done');
	});

	it('a failed state after a long gap is believed', () => {
		processStatus(db, printerId, printing(FILE, 40, 1800), at(30));
		afterGap(300, { state: 'failed', progress: 40, fileName: FILE });
		expect(jobs()[0].status).toBe('failed');
	});
});
