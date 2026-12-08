/** Print planner Phase 2a: an upload "for printer X" (`applyUpload` mode 'printer') only writes per-printer figures. */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDb, runMigrations, type Db } from '../db';
import {
	activity,
	buildPartProfiles,
	buildPlates,
	member,
	organization,
	printers,
	templates,
	user
} from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { parseThreeMfBytes } from '../threemf';
import { makeProjectThreeMf } from '../threemf/fixtures';
import { createBuild } from './create';
import { applyUpload, createUpload } from './plates';
import { loadBuildView } from './view';

let db: Db;
let templateId: string;
process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), 'tmt-ppt-')), 'unused.db');

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	for (const [o, slug] of [
		['org1', 'one'],
		['org2', 'two']
	])
		db.insert(organization).values({ id: o, name: o, slug, createdAt: new Date() }).run();
	for (const [u, role] of [
		['owner', 'owner'],
		['viewer', 'viewer']
	]) {
		db.insert(user)
			.values({ id: u, name: u, email: `${u}@example.test`, createdAt: new Date() })
			.run();
		db.insert(member)
			.values({ id: `m-${u}`, organizationId: 'org1', userId: u, role, createdAt: new Date() })
			.run();
	}
	const add = (id: string, org: string, name: string, catalogId: string | null) =>
		db
			.insert(printers)
			.values({
				id,
				organizationId: org,
				name,
				kind: 'manual',
				host: 'x',
				catalogId,
				createdAt: new Date()
			})
			.run();
	add('p1', 'org1', 'Garage Centauri', 'elegoo-centauri-carbon');
	add('p2', 'org1', 'Shop Centauri', 'elegoo-centauri-carbon');
	add('p3', 'org1', 'P1S', 'bambu-p1s');
	add('px', 'org2', 'Other workspace', null);
});

const HARNESS = [
	{ name: '3DTMT Harness Strap Long.step' },
	{ name: '3DTMT Harness Strap Short.step' }
];
const WING = [{ name: '3DTMT C1 WING LEFT REV B.step' }];
const mk = () =>
	createBuild(db, { organizationId: 'org1', templateId, designId: null, name: 'B' }, 'owner');
const view = (id: string) => loadBuildView(db, id, 'owner')!;

async function upload(
	id: string,
	plates: Parameters<typeof makeProjectThreeMf>[0]['plates'],
	sliced = true
) {
	const bytes = makeProjectThreeMf({ sliced, filamentTypes: ['TPU'], plates });
	return createUpload(
		db,
		id,
		'owner',
		{ name: 'for-p1s.3mf', size: bytes.length },
		await parseThreeMfBytes(bytes),
		view(id)
	);
}
const harnessKeys = (up: Awaited<ReturnType<typeof upload>>, nums: number[]) =>
	Object.fromEntries(
		Object.entries(up.suggestions.mapping).map(([k, v]) => [
			k,
			nums.some((n) => k.startsWith(`${n}:`)) ? 'harness' : v
		])
	);

/** The build's own plates: H1 and H2 (the harness, identical sets), W (the wing). */
async function seedPlates(id: string) {
	const up = await upload(
		id,
		[
			{ name: 'H1', prediction: 14400, weight: 120, filaments: { 1: 120 }, objects: HARNESS },
			{ name: 'H2', prediction: 10800, weight: 67, filaments: { 1: 67 }, objects: HARNESS },
			{ name: 'W', prediction: 3600, weight: 50, filaments: { 1: 50 }, objects: WING }
		],
		false
	);
	await applyUpload(db, id, 'owner', up.uploadId, {
		mapping: harnessKeys(up, [1, 2]),
		filamentMap: {},
		mode: 'plates'
	});
}

const body = (up: Awaited<ReturnType<typeof upload>>, extra: object) => ({
	mapping: harnessKeys(up, [2]),
	filamentMap: {},
	mode: 'printer',
	...extra
});

describe('applyUpload mode "printer"', () => {
	it('matches by content, writes figures only, and leaves plates, profiles and arrangement alone', async () => {
		const id = mk();
		await seedPlates(id);
		const platesBefore = db.select().from(buildPlates).where(eq(buildPlates.buildId, id)).all();
		const profilesBefore = db
			.select()
			.from(buildPartProfiles)
			.where(eq(buildPartProfiles.buildId, id))
			.all();
		const viewBefore = view(id);
		// the other printer's slice numbers the plates differently: wing first, harness second, one stranger
		const up = await upload(id, [
			{ name: 'W', prediction: 3000, weight: 49, filaments: { 1: 49 }, objects: WING },
			{ name: 'H', prediction: 33840, weight: 118, filaments: { 1: 118 }, objects: HARNESS },
			{
				name: 'X',
				prediction: 100,
				weight: 1,
				filaments: { 1: 1 },
				objects: [{ name: 'Mystery bracket' }]
			}
		]);
		const res = await applyUpload(db, id, 'owner', up.uploadId, body(up, { printerId: 'p3' }));
		expect(res.mode).toBe('printer');
		expect(res.printerFigures).toMatchObject({
			printer: 'P1S',
			also: [],
			matched: [
				{ file: 1, plate: 3, estSeconds: 3000, grams: 49 },
				{ file: 2, plate: 2, estSeconds: 33840, grams: 118 }
			],
			unmatched: [3]
		});
		const v = view(id);
		expect(v.plates.find((p) => p.number === 2)!.printerFigures?.p3).toMatchObject({
			estSeconds: 33840,
			grams: 118,
			source: 'file',
			fileName: 'for-p1s.3mf'
		});
		expect(v.plates.find((p) => p.number === 3)!.printerFigures?.p3?.estSeconds).toBe(3000);
		expect(v.plates.find((p) => p.number === 1)!.printerFigures).toBeUndefined();
		// nothing else moved
		expect(db.select().from(buildPlates).where(eq(buildPlates.buildId, id)).all()).toEqual(
			platesBefore
		);
		expect(
			db.select().from(buildPartProfiles).where(eq(buildPartProfiles.buildId, id)).all()
		).toEqual(profilesBefore);
		expect(v.plates.map((p) => [p.number, p.parts, p.estSeconds])).toEqual(
			viewBefore.plates.map((p) => [p.number, p.parts, p.estSeconds])
		);
		const act = db
			.select()
			.from(activity)
			.where(eq(activity.buildId, id))
			.all()
			.filter((a) => a.kind === 'plan.figures');
		expect(act).toHaveLength(1);
		expect(act[0].payload).toMatchObject({ printer: 'P1S', plates: 2, unmatched: 1 });
	});

	it('alsoSameModel writes the same figures for the other printers of that model only', async () => {
		const id = mk();
		await seedPlates(id);
		const up = await upload(id, [
			{ name: 'H', prediction: 33840, weight: 118, filaments: { 1: 118 }, objects: HARNESS }
		]);
		const res = await applyUpload(db, id, 'owner', up.uploadId, {
			...body(up, { printerId: 'p1', alsoSameModel: true }),
			mapping: harnessKeys(up, [1])
		});
		expect(res.printerFigures?.also).toEqual(['Shop Centauri']);
		const fig = view(id).plates.find((p) => p.number === 1)!.printerFigures!;
		expect(Object.keys(fig).sort()).toEqual(['p1', 'p2']);
		expect(fig.p2.estSeconds).toBe(33840);
	});

	it('refuses a printer of another workspace (404), a missing one, a viewer, an unsliced file and a file with no match', async () => {
		const id = mk();
		await seedPlates(id);
		const run = (user: string, uploadId: string, extra: object) => {
			try {
				applyUpload(db, id, user, uploadId, { filamentMap: {}, mode: 'printer', ...extra });
				return 200;
			} catch (e) {
				return (e as { status?: number }).status ?? 500;
			}
		};
		const up = await upload(id, [
			{ name: 'H', prediction: 100, weight: 1, filaments: { 1: 1 }, objects: HARNESS }
		]);
		const m = { mapping: harnessKeys(up, [1]) };
		expect(run('owner', up.uploadId, { ...m, printerId: 'px' })).toBe(404);
		expect(run('owner', up.uploadId, m)).toBe(400);
		expect(run('viewer', up.uploadId, { ...m, printerId: 'p1' })).toBe(403);
		const stranger = await upload(id, [
			{ name: 'X', prediction: 5, objects: [{ name: 'Mystery bracket' }] }
		]);
		expect(run('owner', stranger.uploadId, { mapping: {}, printerId: 'p1' })).toBe(400);
		const unsliced = await upload(id, [{ name: 'H', objects: HARNESS }], false);
		expect(
			run('owner', unsliced.uploadId, { mapping: harnessKeys(unsliced, [1]), printerId: 'p1' })
		).toBe(400);
		// the refused ones left the upload pending: the good one still applies
		const again = await upload(id, [
			{ name: 'H', prediction: 100, weight: 1, filaments: { 1: 1 }, objects: HARNESS }
		]);
		expect(
			run('owner', again.uploadId, { mapping: harnessKeys(again, [1]), printerId: 'p1' })
		).toBe(200);
	});
});
