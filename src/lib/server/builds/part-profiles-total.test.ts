/**
 * What a sliced file teaches about the tires is the same on every install: the print template counts the
 * kit's 16 tires per unit (`copiesTotal`), not the 8 of one print an imported footprint stores, so the
 * learned copies, seconds and grams per copy do not depend on where the geometry row came from.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { StoredSummary } from '#lib/domain/threemf.ts';
import type { PartDef } from '#lib/domain/types.ts';
import { openDb, runMigrations, type Db } from '../db';
import { templatePrintGeometry, templates } from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { learnFromSummary, pieceVolumes } from './part-profiles';

process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), 'tmt-profile-total-')), 'unused.db');

const T = 'tires';
let db: Db;
let templateId: string;

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	templateId = db.select({ id: templates.id }).from(templates).get()!.id;
});

/** The tires' geometry row as a source would store it (the seed row, or an import with its own note). */
function geometry(note: string, copies: number, runs?: number) {
	const where = and(
		eq(templatePrintGeometry.templateId, templateId),
		eq(templatePrintGeometry.slug, T)
	);
	const row = db.select().from(templatePrintGeometry).where(where).get()!;
	const fp = row.footprint as unknown as { pieces: { copies: number }[]; runs?: number };
	delete fp.runs;
	fp.pieces[0].copies = copies;
	if (runs) fp.runs = runs;
	db.update(templatePrintGeometry)
		.set({ footprint: fp as never, sourceNote: note })
		.where(where)
		.run();
}

const part = (qty: number | null = null) =>
	({ slug: T, name: 'Tires', role: 'tire', qty, sourceFile: 'tire.step' }) as unknown as PartDef;

/** One plate of `onPlate` tires that the file prints `runs` times; 3600 s and 400 g per run. */
function summary(onPlate: number, runs: number): StoredSummary {
	return {
		app: 'OrcaSlicer',
		kind: 'project',
		sliced: true,
		printer: null,
		nozzle: 0.4,
		layerHeight: 0.2,
		filaments: [{ index: 1, type: 'TPU', color: '#111111' }],
		warnings: [],
		plates: [
			{
				index: 1,
				name: 'Tires',
				runsHint: runs,
				estSeconds: 3600,
				grams: 400,
				filamentGrams: { '1': 400 },
				hasThumbnail: false,
				objects: [{ id: '2', name: 'tire', filamentIndex: 1, count: onPlate }]
			}
		]
	};
}

const learn = (sum: StoredSummary, qty: number | null = null) =>
	learnFromSummary(db, {
		templateId,
		summary: sum,
		mapping: { '1:2': T },
		filamentMap: { '1': 'tire' },
		allParts: [part(qty)],
		fileName: 'x.3mf',
		uploadId: 'u1'
	}).find((l) => l.slug === T)!;

describe('pieceVolumes counts the tires as the kit total', () => {
	it('seed row 16, kit pack row 8 (kit plate prints twice), stored runs 2, and 16 with stored runs 1: all 16', () => {
		const total = () => pieceVolumes(db, templateId, new Set([T])).get(T)![0];
		expect(total()).toMatchObject({ copies: 16, kitTotal: 16 });
		geometry('kitpack:1.0.0', 8);
		expect(total()).toMatchObject({ copies: 8, kitTotal: 16 });
		geometry('kitpack:1.1.0', 8, 2);
		expect(total()).toMatchObject({ copies: 8, kitTotal: 16 });
		geometry('kitpack:1.1.0', 16, 1);
		expect(total()).toMatchObject({ copies: 16, kitTotal: 16 });
	});

	it('a part that is one piece once (no copies) has no total', () => {
		const wing = pieceVolumes(db, templateId, new Set(['wing-left'])).get('wing-left')![0];
		expect(wing.kitTotal).toBeUndefined();
	});
});

describe('the learned profile of the tires does not depend on the geometry source', () => {
	// 8 tires on the file's plate, printed twice (the kit author's "(PRINT X2)"): the whole kit, 800 g
	const expected = { copies: 1, secondsPerCopy: 7200, gramsByRole: { tire: 800 } };

	it('seed footprint (copies 16)', () => {
		expect(learn(summary(8, 2))).toMatchObject(expected);
	});

	it('kit pack footprint (copies 8, no stored runs, the kit plate prints twice)', () => {
		geometry('kitpack:1.0.0', 8);
		expect(learn(summary(8, 2))).toMatchObject(expected);
	});

	it('imported footprint that stored its runs (8 x 2), and one with all 16 on one plate (16 x 1)', () => {
		geometry('kitpack:1.1.0', 8, 2);
		expect(learn(summary(8, 2))).toMatchObject(expected);
		geometry('kitpack:1.1.0', 16, 1);
		expect(learn(summary(8, 2))).toMatchObject(expected);
	});

	it('all 16 tires sliced on one plate learn the same as on every other install', () => {
		const one = { copies: 1, secondsPerCopy: 3600, gramsByRole: { tire: 400 } };
		expect(learn(summary(16, 1))).toMatchObject(one);
		geometry('kitpack:1.0.0', 8);
		expect(learn(summary(16, 1))).toMatchObject(one);
	});

	it('a part with its own quantity is not a copies part: its pieces per unit stay the raw count', () => {
		geometry('kitpack:1.0.0', 8);
		// qty 2 of a part whose footprint says 8: the file's 16 instances are 2 units of 8 pieces
		expect(learn(summary(8, 2), 2)).toMatchObject({ copies: 2 });
	});
});
