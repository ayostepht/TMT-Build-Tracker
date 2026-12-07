/**
 * `storeExtractedParts` keeps the file's own "(PRINT X2)" as the footprint's `runs`, so the build view's
 * `copiesTotal` (copies x runs) counts the same pieces whatever the plate layout of the source file was:
 * 8 tires on a plate printed twice and 16 on a plate printed once are both 16. Rows stored before this
 * have no `runs` and keep falling back to the kit's own plate.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { strToU8 } from 'fflate';
import { and, eq } from 'drizzle-orm';
import { openDb, runMigrations, type Db } from '../db';
import { member, organization, templatePrintGeometry, templates, user } from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { makeProjectThreeMf } from '../threemf/fixtures';
import { createBuild } from '../builds/create';
import { loadBuildView } from '../builds/view';
import { importPrintGeometry } from './import';
import { extractPartGeometry, type ExtractedPart } from './extract';
import { storeExtractedParts } from './store';

process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), 'tmt-store-runs-')), 'unused.db');

const T = 'tires';
const orgId = 'org1';
let db: Db;
let templateId: string;

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	db.insert(organization)
		.values({ id: orgId, name: 'Chapter', slug: 'chapter', createdAt: new Date() })
		.run();
	db.insert(user)
		.values({ id: 'owner', name: 'Owner', email: 'owner@example.test', createdAt: new Date() })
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
});

const BOX = (sx: number, sy: number, sz: number) => {
	const v = [
		[0, 0, 0],
		[sx, 0, 0],
		[sx, sy, 0],
		[0, sy, 0],
		[0, 0, sz],
		[sx, 0, sz],
		[sx, sy, sz],
		[0, sy, sz]
	];
	const t = [
		[0, 2, 1],
		[0, 3, 2],
		[4, 5, 6],
		[4, 6, 7],
		[0, 1, 5],
		[0, 5, 4],
		[1, 2, 6],
		[1, 6, 5],
		[2, 3, 7],
		[2, 7, 6],
		[3, 0, 4],
		[3, 4, 7]
	];
	return `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter"><resources><object id="1" type="model"><mesh><vertices>${v
		.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`)
		.join('')}</vertices><triangles>${t
		.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`)
		.join('')}</triangles></mesh></object></resources><build/></model>`;
};

/** A kit author's file with `n` tire objects on one plate named `plateName`. */
function tiresFile(n: number, plateName: string) {
	const items = Array.from(
		{ length: n },
		(_, i) => `<item objectid="2" transform="1 0 0 0 1 0 0 0 1 ${20 + i * 90} 60 0" printable="1"/>`
	).join('');
	return makeProjectThreeMf({
		plates: [{ name: plateName, objects: [{ name: '3DTMT P TIRE REV A.STEP', instances: n }] }],
		extra: {
			'3D/3dmodel.model': strToU8(
				`<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"><metadata name="Application">BambuStudio-02.06.00.51</metadata><resources><object id="2" type="model"><components><component p:path="/3D/Objects/object_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object></resources><build>${items}</build></model>`
			),
			'3D/Objects/object_1.model': strToU8(BOX(85, 60, 30))
		}
	});
}

const tireRow = () =>
	db
		.select()
		.from(templatePrintGeometry)
		.where(and(eq(templatePrintGeometry.templateId, templateId), eq(templatePrintGeometry.slug, T)))
		.get()!;
const footprint = () =>
	tireRow().footprint as unknown as { runs?: number; pieces: { copies: number }[] };

async function importTires(n: number, plateName: string) {
	const p = join(mkdtempSync(join(tmpdir(), 'tmt-runs-up-')), 'up.3mf');
	writeFileSync(p, tiresFile(n, plateName));
	const res = await importPrintGeometry(db, templateId, p, 'profile.3mf');
	expect(res.imported).toBeGreaterThanOrEqual(1);
}

const tiresOf = () => {
	const id = createBuild(
		db,
		{ organizationId: orgId, templateId, designId: null, name: 'B' },
		'owner'
	);
	return loadBuildView(db, id, 'owner')!.parts.find((x) => x.slug === T)!;
};

describe('storeExtractedParts stores the plate hint as the footprint runs', () => {
	it('8 tires on a plate named "(PRINT X2)": copies 8, runs 2, 16 tires in the build', async () => {
		await importTires(8, 'TPU Tires (PRINT X2)');
		expect(footprint().pieces[0].copies).toBe(8);
		expect(footprint().runs).toBe(2);
		expect(tiresOf().copies).toBe(16);
	});

	it('a plate with no hint stores an explicit runs 1: 16 on one plate stay 16, not 16 x the kit plate', async () => {
		await importTires(16, 'TPU Tires');
		expect(footprint().pieces[0].copies).toBe(16);
		expect(footprint().runs).toBe(1);
		// the kit's plate 23 prints twice; without the stored 1 this would count 32
		expect(tiresOf().copies).toBe(16);
	});

	it('a row stored without runs keeps the kit plate fallback (8 x 2)', async () => {
		await importTires(8, 'TPU Tires');
		const fp = footprint();
		delete fp.runs;
		db.update(templatePrintGeometry)
			.set({ footprint: fp as never })
			.where(
				and(eq(templatePrintGeometry.templateId, templateId), eq(templatePrintGeometry.slug, T))
			)
			.run();
		expect(footprint().runs).toBeUndefined();
		expect(tiresOf().copies).toBe(16);
	});

	it('a part whose plates differ in hint takes the hint of the busiest plate, the one its copies come from', async () => {
		const bytes = makeProjectThreeMf({
			plates: [
				{ name: 'Few (PRINT X3)', objects: [{ name: '3DTMT P TIRE REV A.STEP', instances: 2 }] },
				{ name: 'Many (PRINT X2)', objects: [{ name: '3DTMT P TIRE REV A.STEP', instances: 8 }] }
			],
			extra: {
				'3D/3dmodel.model': strToU8(
					`<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"><metadata name="Application">BambuStudio-02.06.00.51</metadata><resources><object id="2" type="model"><components><component p:path="/3D/Objects/object_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object></resources><build><item objectid="2" transform="1 0 0 0 1 0 0 0 1 20 60 0" printable="1"/></build></model>`
				),
				'3D/Objects/object_1.model': strToU8(BOX(85, 60, 30))
			}
		});
		const res = await extractPartGeometry(
			() => [bytes],
			[
				{
					slug: T,
					name: 'Tires',
					sourceFile: '3DTMT P TIRE REV A.STEP',
					qty: null as number | null
				}
			]
		);
		const part = res.parts.find((p) => p.slug === T)!;
		// the busiest plate (8 tires, "(PRINT X2)") gives the copies and the hint; the 2-tire plate's x3 is not used
		expect(part.pieces[0].copies).toBe(8);
		storeExtractedParts(db, templateId, [part], 'profile.3mf');
		expect(footprint().runs).toBe(2);
	});

	it('a hint that is missing or not a number is stored as 1', () => {
		const base = {
			slug: T,
			plate: 1,
			unitsPerPlate: 1,
			pieces: [] as ExtractedPart['pieces']
		};
		const geo = {
			objectId: '1',
			positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
			indices: new Uint32Array([0, 1, 2]),
			w: 10,
			d: 10,
			h: 1,
			placedW: 10,
			placedD: 10,
			angleDeg: 0,
			hull: [
				[0, 0],
				[10, 0],
				[0, 10]
			] as [number, number][],
			tris: 1
		};
		const piece = {
			name: T,
			objectId: '1',
			copies: 8,
			onPlate: 8,
			filamentIndex: 1,
			settings: {},
			geometry: geo
		};
		for (const hint of [0, Number.NaN, undefined as unknown as number]) {
			storeExtractedParts(
				db,
				templateId,
				[{ ...base, runsHint: hint, pieces: [piece] } as ExtractedPart],
				'profile.3mf'
			);
			expect(footprint().runs).toBe(1);
		}
	});
});
