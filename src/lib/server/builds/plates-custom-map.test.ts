import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { timeStats } from '#lib/domain/accounting.ts';
import { isCustomPlate } from '#lib/domain/custom.ts';
import { ApiError } from '../access';
import { uploadsDir } from '../config';
import { openDb, runMigrations, type Db } from '../db';
import {
	buildPlates,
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
	plateThumbnailFile,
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
