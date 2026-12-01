<<<<<<< HEAD
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
=======
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
// `rmSync` of an upload's folder can be made to fail (the flag), to prove a failed cleanup never fails an apply
const rm = vi.hoisted(() => ({ fail: false }));
vi.mock('node:fs', async (orig) => {
	const m = await orig<typeof import('node:fs')>();
	return {
		...m,
		rmSync: (p: Parameters<typeof m.rmSync>[0], o?: Parameters<typeof m.rmSync>[1]) => {
			if (rm.fail && String(p).includes('/3mf/')) throw new Error('rm failed');
			return m.rmSync(p, o);
		}
	};
});
>>>>>>> origin/edge
import { timeStats } from '#lib/domain/accounting.ts';
import { isCustomPlate } from '#lib/domain/custom.ts';
import { ApiError } from '../access';
import { uploadsDir } from '../config';
<<<<<<< HEAD
import { openDb, runMigrations, type Db } from '../db';
import {
	buildPlates,
=======
import { openDb, runMigrations, sqliteOf, type Db } from '../db';
import { subscribeBuildEvents } from '../events';
import {
	buildPlates,
	buildUploads,
>>>>>>> origin/edge
	member,
	organization,
	printerJobs,
	printRuns,
	templates,
	user
} from '../db/schema';
import { createPrinter } from '../printers/store';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { parseThreeMfBytes } from '../threemf';
import { makeProjectThreeMf, type FixtureOptions } from '../threemf/fixtures';
import { addRun, setPartStatus, skipParts, updatePlate } from './actions';
import { addCustomPiece } from './custom-pieces';
import { createBuild } from './create';
import {
	applyUpload,
	createUpload,
<<<<<<< HEAD
	plateThumbnailFile,
=======
	discardUpload,
	plateThumbnailFile,
	uploadDir,
>>>>>>> origin/edge
	setPlateLayout,
	suggestUpload
} from './plates';
import { BuildStartedError } from './started-guard';
import { loadBuildView } from './view';

// A sliced file's plate mapped to one of the build's custom parts: written at its file plate number
// ("Use these plates") or updated in place ("Keep my plates").

let db: Db;
let templateId: string;
const orgId = 'org1';
process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), 'tmt-custommap-')), 'unused.db');

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	db.insert(organization)
		.values({ id: orgId, name: 'Chapter', slug: 'chapter', createdAt: new Date() })
		.run();
	for (const u of ['owner', 'viewer'])
		db.insert(user)
			.values({ id: u, name: `User ${u}`, email: `${u}@example.test`, createdAt: new Date() })
			.run();
	db.insert(member)
		.values({
			id: 'm1',
			organizationId: orgId,
			userId: 'owner',
			role: 'owner',
			createdAt: new Date()
		})
		.run();
	db.insert(member)
		.values({
			id: 'm2',
			organizationId: orgId,
			userId: 'viewer',
			role: 'viewer',
			createdAt: new Date()
		})
		.run();
});

const mk = () =>
	createBuild(db, { organizationId: orgId, templateId, designId: null, name: 'B' }, 'owner');
const view = (id: string) => loadBuildView(db, id, 'owner')!;
const customPlates = (id: string) => view(id).plates.filter(isCustomPlate);
const status = (fn: () => unknown) => {
	try {
		fn();
	} catch (e) {
		if (e instanceof ApiError) return e.status;
		throw e;
	}
	return 0;
};

async function upload(id: string, o: FixtureOptions, name = 'f.3mf') {
	const bytes = makeProjectThreeMf(o);
	return createUpload(
		db,
		id,
		'owner',
		{ name, size: bytes.length },
		await parseThreeMfBytes(bytes),
		view(id)
	);
}
/** A custom part made from a one-plate file: "Beta bar" (primary, 2 h, 30 g). */
async function withPart(id: string, name = 'Beta bar', prediction = 7200) {
	const up = await upload(id, {
		sliced: true,
		filamentTypes: ['PETG'],
		plates: [
			{ name: 'BAR', prediction, weight: 30, filaments: { 1: 30 }, objects: [{ name: 'Beta bar' }] }
		]
	});
	const r = addCustomPiece(db, id, 'owner', up.uploadId, { name, filamentMap: { '1': 'primary' } });
	const piece = view(id).customPieces.find((c) => c.id === r.pieceId)!;
	return { r, piece, slug: piece.parts[0] };
}
/** A three-plate file: kit part, the custom part's plate, another kit part. */
const midFile = (o: Partial<FixtureOptions> = {}): FixtureOptions => ({
	sliced: true,
	filamentTypes: ['PETG', 'TPU'],
	plates: [
		{
			name: 'LEFT',
			prediction: 3600,
			weight: 10,
			filaments: { 1: 10 },
			objects: [{ name: '3DTMT A1 HANDLE LEFT REV A.STEP' }]
		},
		{
			name: 'BAR V2',
			prediction: 5400,
			weight: 42,
			filaments: { 1: 30, 2: 12 },
			objects: [{ name: 'Beta bar v2' }]
		},
		{
			name: 'RIGHT',
			prediction: 1800,
			weight: 8,
			filaments: { 1: 8 },
			objects: [{ name: '3DTMT A1 HANDLE RIGHT REV A.STEP' }]
		}
	],
	...o
});
const keys = (up: Awaited<ReturnType<typeof upload>>) =>
	up.summary.plates.map((p) => `${p.index}:${p.objects[0].id}`);
const apply = (id: string, uploadId: string, body: Record<string, unknown>) =>
	applyUpload(db, id, 'owner', uploadId, { filamentMap: { '1': 'primary', '2': 'soft' }, ...body });

describe('Use these plates: a file plate for a custom part', () => {
	it("puts the custom part at its file plate number, keeps what is the part's, replaces its old plate", async () => {
		const id = mk();
		const { piece, slug, r } = await withPart(id);
		const oldNumber = piece.plates[0];
		// the part keeps a print log, a status and its color
		setPartStatus(db, id, 'owner', slug, { status: 'Printed' });
		addRun(db, id, 'owner', { date: '2026-03-01', result: 'Success', partSlug: slug, grams: 5 });
		const other = await withPart(id, 'Other piece');
		const up = await upload(id, midFile());
		const [k1, k2, k3] = keys(up);
		const res = apply(id, up.uploadId, {
			confirm: true,
			mapping: { [k1]: 'handle-left', [k2]: slug, [k3]: 'handle-right' }
		});
		expect(res).toMatchObject({ plates: 3, customPlates: 1, skipped: 0 });
		const v = view(id);
		expect(v.plates.map((p) => p.number)).toEqual([1, 2, 3, 4]);
		// plate 2 is the custom part's: file name, time, grams per colour, picture
		const p2 = v.plates[1];
		expect(p2).toMatchObject({
			number: 2,
			name: 'BAR V2',
			source: `custom:${r.pieceId}`,
			parts: [slug],
			estSeconds: 5400,
			estSource: 'slicer',
			slicerGrams: 42,
			gramsSource: 'file',
			runs: 1,
			perPartRuns: false
		});
		expect(p2.filamentGrams).toEqual({ primary: 30, soft: 12 });
		const thumb = plateThumbnailFile(db, id, 'owner', 2);
		expect(thumb && existsSync(thumb)).toBe(true);
		expect(thumb).toBe(join(uploadsDir(), `plates/${id}/${slug}.png`));
		// the old plate is gone (the piece has one plate) and the other custom piece went after the last number
		expect(customPlates(id).filter((p) => p.parts[0] === slug)).toHaveLength(1);
		expect(oldNumber).not.toBe(2);
		expect(v.plates[3]).toMatchObject({ number: 4, parts: [other.slug] });
		expect(v.plates[0].source).toMatch(/^upload:/);
		expect(v.plates[2].source).toMatch(/^upload:/);
		// the part keeps its status, log, colour, piece and place in the lists
		expect(v.state[slug].status).toBe('Printed');
		expect(v.runs.filter((x) => x.partSlug === slug)).toHaveLength(1);
		const cp = v.customPieces.find((c) => c.id === r.pieceId)!;
		expect(cp.parts).toEqual([slug]);
		expect(cp.plates).toEqual([2]);
		expect(cp.colors[0].roles[0].role).toBe('primary');
		expect(v.parts.find((p) => p.slug === slug)).toMatchObject({
			section: 'Custom',
			custom: { pieceId: r.pieceId }
		});
		// totals count the custom plate once with the file's numbers
		const t = timeStats(v).totalSec;
		expect(t).toBe(3600 + 5400 + 1800 + 7200);
	});

	it('carries a typed time and typed grams of the old plate, with the plate rewritten', async () => {
		const id = mk();
		const { piece, slug } = await withPart(id);
		updatePlate(db, id, 'owner', piece.plates[0], { manualEstSeconds: 9000, slicerGrams: 55 });
		const up = await upload(id, midFile());
		const [k1, k2] = keys(up);
		apply(id, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: slug } });
		const p = view(id).plates.find((x) => x.parts[0] === slug)!;
		expect(p.number).toBe(2);
		expect(p).toMatchObject({
			estSeconds: 9000,
			estSource: 'manual',
			slicerGrams: 55,
			gramsSource: 'user'
		});
		// the file's own seconds are stored under the typed ones
		const row = db
			.select()
			.from(buildPlates)
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 2)))
			.get()!;
		expect(row.estSeconds).toBe(5400);
	});

	it('leaves custom plates the file does not map after the highest number, in order, unchanged', async () => {
		const id = mk();
		const a = await withPart(id, 'A', 1000);
		const b = await withPart(id, 'B', 2000);
		const up = await upload(id, midFile());
		const [k1, k2] = keys(up);
		apply(id, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: b.slug } });
		const v = view(id);
		expect(v.plates.map((p) => [p.number, p.parts[0]])).toEqual([
			[1, 'handle-left'],
			[2, b.slug],
			[3, a.slug]
		]);
		expect(v.plates[2]).toMatchObject({ estSeconds: 1000, name: 'A' });
	});

	it('refuses a plate that mixes a custom part with kit parts, and two plates for one custom part, and changes nothing', async () => {
		const id = mk();
		const { slug } = await withPart(id);
		const up = await upload(id, {
			sliced: true,
			filamentTypes: ['PETG'],
			plates: [
				{
					name: 'MIX',
					prediction: 100,
					objects: [{ name: '3DTMT A1 HANDLE LEFT REV A.STEP' }, { name: 'Beta bar' }]
				},
				{ name: 'B', prediction: 100, objects: [{ name: 'Beta bar 2' }] }
			]
		});
		const before = JSON.stringify(view(id).plates);
		const [o1, o2] = up.summary.plates[0].objects.map((o) => `1:${o.id}`);
		const [p2] = keys({
			...up,
			summary: { ...up.summary, plates: [up.summary.plates[1]] }
		} as typeof up);
		expect(
			status(() => apply(id, up.uploadId, { mapping: { [o1]: 'handle-left', [o2]: slug } }))
		).toBe(400);
		expect(() =>
			apply(id, up.uploadId, { mapping: { [o1]: slug, [o2]: slug, [p2]: slug } })
		).toThrow(/already on plate 1/);
		expect(JSON.stringify(view(id).plates)).toBe(before);
		expect(
			status(() =>
				apply(id, up.uploadId, { mapping: { [o1]: slug, [o2]: slug, [p2]: 'handle-right' } })
			)
		).toBe(0);
	});

	it("refuses a custom slug that is not one of this build's active custom parts", async () => {
		const mine = mk();
		const theirs = mk();
		const foreign = await withPart(theirs, 'Theirs');
		const { slug } = await withPart(mine);
		const up = await upload(mine, midFile());
		const [k1, k2] = keys(up);
		for (const bad of [foreign.slug, 'custom-deadbeef', '__proto__', 'constructor'])
			expect(
				status(() => apply(mine, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: bad } }))
			).toBe(400);
		// a custom part marked Not printing is not offered either
		skipParts(db, mine, 'owner', { slugs: [slug], skip: true });
		expect(
			status(() => apply(mine, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: slug } }))
		).toBe(400);
		// a viewer cannot change the plates
		expect(
			status(() => applyUpload(db, mine, 'viewer', up.uploadId, { mapping: { [k2]: slug } }))
		).toBe(403);
	});

	it('refuses to remove every kit plate when only custom parts are mapped', async () => {
		const id = mk();
		const { slug } = await withPart(id);
		const kitBefore = view(id).plates.filter((p) => !isCustomPlate(p)).length;
		expect(kitBefore).toBeGreaterThan(0);
		const up = await upload(id, midFile());
		const [, k2] = keys(up);
		expect(() => apply(id, up.uploadId, { mapping: { [k2]: slug } })).toThrow(
			/Only custom parts are mapped/
		);
		expect(view(id).plates.filter((p) => !isCustomPlate(p))).toHaveLength(kitBefore);
	});

	it('is covered by the started guard: a part Printing by hand needs confirm, a live job refuses', async () => {
		const id = mk();
		const { slug } = await withPart(id);
		const up = await upload(id, midFile());
		const [k1, k2] = keys(up);
		const mapping = { [k1]: 'handle-left', [k2]: slug };
		setPartStatus(db, id, 'owner', slug, { status: 'Printing' });
		expect(() => apply(id, up.uploadId, { mapping })).toThrow(BuildStartedError);
		expect(view(id).plates.some((p) => p.name === 'BAR V2')).toBe(false);
		const printerId = createPrinter(db, orgId, 'owner', {
			name: 'Shop',
			kind: 'elegoo-sdcp',
			host: '10.0.0.9',
			catalogId: 'elegoo-centauri-carbon'
		}).id;
		db.insert(printerJobs)
			.values({
				printerId,
				buildId: id,
				plateNumber: view(id).customPieces[0].plates[0],
				partSlugs: [slug],
				status: 'printing',
				startedAt: new Date()
			})
			.run();
		expect(() => apply(id, up.uploadId, { mapping, confirm: true })).toThrow(/is printing on Shop/);
		db.delete(printerJobs).run();
		expect(apply(id, up.uploadId, { mapping, confirm: true }).customPlates).toBe(1);
	});

	it('converts plate-attached logs of the old custom plate first, as for kit plates', async () => {
		const id = mk();
		const { piece, slug } = await withPart(id);
		addRun(db, id, 'owner', {
			date: '2026-03-01',
			result: 'Success',
			plateNumber: piece.plates[0],
			grams: 9
		});
		const up = await upload(id, midFile());
		const [k1, k2] = keys(up);
		const mapping = { [k1]: 'handle-left', [k2]: slug };
		expect(status(() => apply(id, up.uploadId, { mapping }))).toBe(409);
		apply(id, up.uploadId, { mapping, convertRuns: true });
		const runs = db.select().from(printRuns).where(eq(printRuns.buildId, id)).all();
		expect(runs.every((x) => x.plateNumber === null)).toBe(true);
		expect(runs.map((x) => x.partSlug)).toContain(slug);
	});

	it('a later layout change puts custom plates after the kit plates again', async () => {
		const id = mk();
		const { slug } = await withPart(id);
		const up = await upload(id, midFile());
		const [k1, k2] = keys(up);
		apply(id, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: slug } });
		expect(view(id).plates[1].parts[0]).toBe(slug);
		const key = 'xpa';
		setPlateLayout(db, id, 'owner', { key, confirm: true });
		const v = view(id);
		const last = v.plates[v.plates.length - 1];
		expect(last.parts[0]).toBe(slug);
		expect(v.plates.filter((p) => !isCustomPlate(p)).length).toBe(v.plates.length - 1);
	});
});

<<<<<<< HEAD
=======
describe('runs of a custom plate from the file', () => {
	it('caps the "x50" hint of the file name at 20', async () => {
		const id = mk();
		const { slug } = await withPart(id);
		const f = midFile();
		f.plates[1].name = 'BAR (PRINT X50)';
		const up = await upload(id, f);
		const [k1, k2] = keys(up);
		apply(id, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: slug } });
		expect(view(id).plates.find((p) => p.parts[0] === slug)?.runs).toBe(20);
	});
});

>>>>>>> origin/edge
describe('Keep my plates: a file plate for a custom part', () => {
	it('updates the custom plate in place: time, grams, picture; not number, name or runs', async () => {
		const id = mk();
		const { piece, slug } = await withPart(id);
		const n = piece.plates[0];
		const before = view(id);
		const kitSources = before.plates.filter((p) => !isCustomPlate(p)).map((p) => p.source);
		const up = await upload(id, midFile());
		const [k1, k2] = keys(up);
		const res = apply(id, up.uploadId, {
			mode: 'template',
			mapping: { [k1]: 'handle-left', [k2]: slug }
		});
		expect(res).toMatchObject({ mode: 'template', customPlates: 1, plates: 0 });
		const v = view(id);
		const p = v.plates.find((x) => x.parts[0] === slug)!;
		expect(p).toMatchObject({
			number: n,
			name: 'Beta bar',
			estSeconds: 5400,
			slicerGrams: 42,
			gramsSource: 'file',
			runs: 1
		});
		expect(p.filamentGrams).toEqual({ primary: 30, soft: 12 });
		expect(plateThumbnailFile(db, id, 'owner', n)).toBeTruthy();
		expect(v.plates.filter((x) => !isCustomPlate(x)).map((x) => x.source)).toEqual(kitSources);
	});

	it('a typed time and typed grams win', async () => {
		const id = mk();
		const { piece, slug } = await withPart(id);
		updatePlate(db, id, 'owner', piece.plates[0], { manualEstSeconds: 9000, slicerGrams: 55 });
		const up = await upload(id, midFile());
		const [k1, k2] = keys(up);
		apply(id, up.uploadId, { mode: 'template', mapping: { [k1]: 'handle-left', [k2]: slug } });
		const p = view(id).plates.find((x) => x.parts[0] === slug)!;
		expect(p).toMatchObject({
			estSeconds: 9000,
			estSource: 'manual',
			slicerGrams: 55,
			gramsSource: 'user'
		});
	});

	it('works with only a custom part mapped, and refuses the same rules', async () => {
		const id = mk();
		const { slug } = await withPart(id);
		const up = await upload(id, midFile());
		const [k1, k2, k3] = keys(up);
		expect(
			status(() =>
				apply(id, up.uploadId, { mode: 'template', mapping: { [k2]: slug, [k3]: slug } })
			)
		).toBe(400);
		expect(
			status(() =>
				apply(id, up.uploadId, {
					mode: 'template',
					mapping: { [k1]: 'handle-left', [k2]: slug, [k3]: 'foreign' }
				})
			)
		).toBe(400);
		expect(apply(id, up.uploadId, { mode: 'template', mapping: { [k2]: slug } }).customPlates).toBe(
			1
		);
	});
});

describe('the matcher suggestion', () => {
	it('preselects a custom part named like the object, never on a weak match', async () => {
		const id = mk();
		const { slug } = await withPart(id, 'Beta bar v2');
		const up = await upload(id, midFile());
		const [k1, k2, k3] = keys(up);
		const s = suggestUpload(view(id), up.summary);
		expect(s.mapping[k2]).toBe(slug);
		expect(s.matches[k2].confidence).toBeGreaterThanOrEqual(0.8);
		expect(s.mapping[k1]).toBe('handle-left');
		expect(s.mapping[k3]).toBe('handle-right');
		// the colour tally knows the custom part's role
		expect(s.filamentMap['1']).toBeTruthy();
	});
});
<<<<<<< HEAD
=======

describe('file work follows the commit', () => {
	afterEach(() => vi.restoreAllMocks());
	const uploadStatus = (uploadId: string) =>
		db
			.select({ s: buildUploads.status })
			.from(buildUploads)
			.where(eq(buildUploads.id, uploadId))
			.get()?.s;

	it('keeps the upload folder when the apply is refused, and removes it after both modes', async () => {
		const id = mk();
		const { slug } = await withPart(id);
		const up = await upload(id, midFile());
		const [k1, k2, k3] = keys(up);
		// refused (the custom part on two plates): nothing changes, the folder is still there
		expect(status(() => apply(id, up.uploadId, { mapping: { [k2]: slug, [k3]: slug } }))).toBe(400);
		expect(existsSync(uploadDir(up.uploadId))).toBe(true);
		expect(uploadStatus(up.uploadId)).toBe('parsed');
		apply(id, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: slug } });
		expect(existsSync(uploadDir(up.uploadId))).toBe(false);
		expect(plateThumbnailFile(db, id, 'owner', 2)).toBeTruthy();
		// template mode
		const up2 = await upload(id, midFile());
		const [, m2] = keys(up2);
		apply(id, up2.uploadId, { mode: 'template', mapping: { [m2]: slug } });
		expect(existsSync(uploadDir(up2.uploadId))).toBe(false);
		expect(plateThumbnailFile(db, id, 'owner', 2)).toBeTruthy();
	});

	it('a thumbnail that cannot be copied is logged and skipped, the apply still succeeds', async () => {
		const id = mk();
		const { slug } = await withPart(id);
		const up = await upload(id, midFile());
		const [k1, k2] = keys(up);
		// a directory where the picture should go: the copy fails
		rmSync(join(uploadsDir(), `plates/${id}/${slug}.png`), { force: true });
		mkdirSync(join(uploadsDir(), `plates/${id}/${slug}.png`), { recursive: true });
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		const res = apply(id, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: slug } });
		expect(res.customPlates).toBe(1);
		expect(log).toHaveBeenCalledWith(
			expect.stringContaining('thumbnail not written'),
			expect.anything()
		);
		expect(view(id).plates.find((p) => p.parts[0] === slug)).toMatchObject({ number: 2 });
		expect(uploadStatus(up.uploadId)).toBe('applied');
		expect(existsSync(uploadDir(up.uploadId))).toBe(false);
	});

	it('runs the file work when something after the commit throws (the SSE publish)', async () => {
		const id = mk();
		const { slug } = await withPart(id);
		const up = await upload(id, midFile());
		const [k1, k2] = keys(up);
		const off = subscribeBuildEvents(id, () => {
			throw new Error('listener failed');
		});
		expect(() => apply(id, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: slug } })).toThrow(
			/listener failed/
		);
		off();
		// the transaction had committed: the plates, the thumbnail and the folder removal all happened
		expect(uploadStatus(up.uploadId)).toBe('applied');
		expect(view(id).plates.map((p) => p.number)).toContain(2);
		expect(plateThumbnailFile(db, id, 'owner', 2)).toBeTruthy();
		expect(existsSync(uploadDir(up.uploadId))).toBe(false);
	});

	it('does not run it when the transaction rolls back after the callback finished', async () => {
		const id = mk();
		const { slug } = await withPart(id);
		const before = JSON.stringify(view(id).plates);
		const up = await upload(id, midFile());
		const [k1, k2] = keys(up);
		rmSync(join(uploadsDir(), `plates/${id}/${slug}.png`), { force: true });
		// the activity row is written after the callback: make that insert fail, so the whole change rolls back
		sqliteOf(db).exec(
			`CREATE TRIGGER no_activity BEFORE INSERT ON activity BEGIN SELECT RAISE(ABORT, 'no activity'); END`
		);
		expect(() => apply(id, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: slug } })).toThrow(
			/no activity/
		);
		sqliteOf(db).exec('DROP TRIGGER no_activity');
		expect(uploadStatus(up.uploadId)).toBe('parsed');
		expect(JSON.stringify(view(id).plates)).toBe(before);
		expect(existsSync(uploadDir(up.uploadId))).toBe(true);
		expect(existsSync(join(uploadsDir(), `plates/${id}/${slug}.png`))).toBe(false);
		// and the same upload can still be applied
		expect(
			apply(id, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: slug } }).customPlates
		).toBe(1);
	});
});

describe('discarding an upload', () => {
	const rowStatus = (uploadId: string) =>
		db
			.select({ s: buildUploads.status })
			.from(buildUploads)
			.where(eq(buildUploads.id, uploadId))
			.get()?.s;

	it('discards a parsed upload and removes its folder, once', async () => {
		const id = mk();
		const up = await upload(id, midFile());
		expect(existsSync(uploadDir(up.uploadId))).toBe(true);
		discardUpload(db, id, 'owner', up.uploadId);
		expect(rowStatus(up.uploadId)).toBe('discarded');
		expect(existsSync(uploadDir(up.uploadId))).toBe(false);
		discardUpload(db, id, 'owner', up.uploadId); // a retry changes nothing
		expect(rowStatus(up.uploadId)).toBe('discarded');
	});

	it('a late discard cannot overwrite an applied upload or delete the folder an apply copies from', async () => {
		const id = mk();
		const up = await upload(id, midFile());
		const [k1] = keys(up);
		// the apply won the race: the row is applied, its folder is still being read
		db.update(buildUploads)
			.set({ status: 'applied' })
			.where(eq(buildUploads.id, up.uploadId))
			.run();
		writeFileSync(join(uploadDir(up.uploadId), 'marker'), 'x');
		discardUpload(db, id, 'owner', up.uploadId);
		expect(rowStatus(up.uploadId)).toBe('applied');
		expect(existsSync(join(uploadDir(up.uploadId), 'marker'))).toBe(true);
		expect(k1).toBeTruthy();
	});

	it('is refused for a viewer and for an upload of another build', async () => {
		const id = mk();
		const other = mk();
		const up = await upload(id, midFile());
		expect(status(() => discardUpload(db, id, 'viewer', up.uploadId))).toBe(403);
		expect(status(() => discardUpload(db, other, 'owner', up.uploadId))).toBe(404);
		expect(existsSync(uploadDir(up.uploadId))).toBe(true);
	});
});

describe('the end of an apply', () => {
	afterEach(() => {
		rm.fail = false;
		vi.restoreAllMocks();
	});
	const rowStatus = (uploadId: string) =>
		db
			.select({ s: buildUploads.status })
			.from(buildUploads)
			.where(eq(buildUploads.id, uploadId))
			.get()?.s;

	it('a failed folder removal after a committed apply is logged, the apply still succeeds', async () => {
		const id = mk();
		const { slug } = await withPart(id);
		const up = await upload(id, midFile());
		const [k1, k2] = keys(up);
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		rm.fail = true;
		const res = apply(id, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: slug } });
		rm.fail = false;
		expect(res.customPlates).toBe(1);
		expect(rowStatus(up.uploadId)).toBe('applied');
		expect(log).toHaveBeenCalledWith(expect.stringContaining('not cleaned up'), expect.anything());
		expect(view(id).plates.map((p) => p.number)).toContain(2);
	});

	it('the original error is what the caller sees, even when the cleanup would also fail', async () => {
		const id = mk();
		const { slug } = await withPart(id);
		const up = await upload(id, midFile());
		const [k1, k2] = keys(up);
		sqliteOf(db).exec(
			`CREATE TRIGGER no_activity BEFORE INSERT ON activity BEGIN SELECT RAISE(ABORT, 'no activity'); END`
		);
		rm.fail = true;
		expect(() => apply(id, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: slug } })).toThrow(
			/no activity/
		);
	});

	it('an apply cannot overwrite a discard that landed after it read the upload (409, nothing changed)', async () => {
		const id = mk();
		const { slug } = await withPart(id);
		const before = JSON.stringify(view(id).plates);
		const up = await upload(id, midFile());
		const [k1, k2] = keys(up);
		// the apply updates `builds` before it finishes the upload: a discard lands right there
		sqliteOf(db).exec(
			`CREATE TRIGGER late_discard AFTER UPDATE ON builds BEGIN UPDATE build_uploads SET status = 'discarded' WHERE id = '${up.uploadId}'; END`
		);
		expect(
			status(() => apply(id, up.uploadId, { mapping: { [k1]: 'handle-left', [k2]: slug } }))
		).toBe(409);
		sqliteOf(db).exec('DROP TRIGGER late_discard');
		// the whole apply rolled back, including the discard the trigger wrote: the upload is as it was
		expect(rowStatus(up.uploadId)).toBe('parsed');
		expect(JSON.stringify(view(id).plates)).toBe(before);
		expect(existsSync(uploadDir(up.uploadId))).toBe(true);
	});
});
>>>>>>> origin/edge
