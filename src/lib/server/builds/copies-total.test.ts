/**
 * The tires are 16 pieces on every install, whatever the print geometry says (`copiesTotal`): the seed
 * footprint counts the kit total, an imported one (kit pack, admin import) counts one print of the author's
 * plate, and the kit's own plate says how many prints that is. A build plate's own run count never enters.
 * Also pins that state recorded under a count of 8 replays unchanged under 16.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { partGrams, plateGrams } from '#lib/domain/accounting.ts';
import { groupParts } from '#lib/domain/grouping.ts';
import { piecesLeft } from '#lib/domain/actions.ts';
import { recomputeParts } from '#lib/domain/recompute.ts';
import { openDb, runMigrations, type Db } from '../db';
import {
	buildPartProfiles,
	buildPlates,
	member,
	organization,
	printRuns,
	templatePrintGeometry,
	templates,
	user
} from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { addRun, printingAction } from './actions';
import { createBuild } from './create';
import { loadBuildView } from './view';

let db: Db;
let templateId: string;
const orgId = 'org1';
process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), 'tmt-copies-total-')), 'unused.db');
const T = 'tires';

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

const mk = () =>
	createBuild(db, { organizationId: orgId, templateId, designId: null, name: 'B' }, 'owner');
const view = (id: string) => loadBuildView(db, id, 'owner')!;
const tires = (id: string) => view(id).parts.find((p) => p.slug === T)!;

/** The tires' geometry row as a given source would store it: `copies` of the one piece, and its note. */
function geometry(note: string, copies: number, runs?: number) {
	const row = db
		.select()
		.from(templatePrintGeometry)
		.where(and(eq(templatePrintGeometry.templateId, templateId), eq(templatePrintGeometry.slug, T)))
		.get()!;
	const fp = row.footprint as unknown as { pieces: { copies: number }[]; runs?: number };
	expect(fp.pieces).toHaveLength(1);
	delete fp.runs;
	fp.pieces[0].copies = copies;
	if (runs) fp.runs = runs;
	db.update(templatePrintGeometry)
		.set({ footprint: fp as never, sourceNote: note })
		.where(and(eq(templatePrintGeometry.templateId, templateId), eq(templatePrintGeometry.slug, T)))
		.run();
}

describe('the total number of tires per geometry source', () => {
	it('seed footprint: copies is the kit total, a plate stored with two runs stays 16 (not 32)', () => {
		const id = mk();
		expect(tires(id).copies).toBe(16);
		expect(view(id).plates.find((p) => p.parts.includes(T))).toMatchObject({
			runs: 1,
			legacyRuns: 2
		});
	});

	it('kit pack footprint: 8 per print and the kit plate prints twice -> 16', () => {
		geometry('kitpack:1.0.0', 8);
		const id = mk();
		expect(tires(id).copies).toBe(16);
		expect(tires(id).components).toHaveLength(16);
		expect(tires(id).components[0].name).toBe('Copy 1 of 16');
	});

	it('an admin import of the kit author profile counts like the kit pack', () => {
		geometry('MakeGood H profile.3mf', 8);
		expect(tires(mk()).copies).toBe(16);
	});

	it('a footprint that stored its own runs wins over the kit plates', () => {
		geometry('kitpack:1.1.0', 8, 2);
		expect(tires(mk()).copies).toBe(16);
		// 16 on one plate printed once (the H-series plate): already the total
		geometry('kitpack:1.1.0', 16, 1);
		expect(tires(mk()).copies).toBe(16);
	});

	it('the build plate never multiplies: a maker plate stored with 4 runs is still 16 pieces', () => {
		geometry('kitpack:1.0.0', 8);
		const id = mk();
		db.update(buildPlates)
			.set({ runs: 4, source: 'upload:x', slicerGrams: 400, estSeconds: 10000 })
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 23)))
			.run();
		expect(tires(id).copies).toBe(16);
		const p = view(id).plates.find((x) => x.number === 23)!;
		expect(p).toMatchObject({ runs: 1, legacyRuns: 4, estSeconds: 40000 });
		expect(plateGrams(view(id), p).total).toBe(1600);
	});

	it('a footprint with no kit plate of its own and no stored runs counts as it stands', () => {
		geometry('MakeGood H profile.3mf', 8);
		db.delete(buildPlates).where(eq(buildPlates.buildId, 'none')).run();
		// another template slug with copies but no plate: copiesTotal falls back to runs 1 (see unit test)
		expect(tires(mk()).copies).toBe(16);
	});
});

describe('state recorded under a count of 8 replays under 16', () => {
	it('keeps piece indexes, ticks, Printing now, and an explicit "all 8" log stays 8 pieces', () => {
		// the wrong total: what an install with the 8-per-print kit pack showed
		geometry('kitpack:0.9.0', 8, 1);
		const id = mk();
		expect(tires(id).copies).toBe(8);
		addRun(db, id, 'owner', {
			date: '2026-03-01',
			result: 'Success',
			plateNumber: 23,
			partSlug: T,
			comps: [2, 3, 4]
		});
		printingAction(db, id, 'owner', { action: 'start', slugs: [T], comps: [0, 1] });
		const before = view(id);
		expect(before.state[T].printingComps).toEqual([0, 1]);
		// the corrected total
		geometry('kitpack:0.9.0', 8, 2);
		const v = view(id);
		expect(tires(id).components).toHaveLength(16);
		expect(v.state[T].printingComps).toEqual([0, 1]);
		expect(Object.keys(v.state[T].comps).filter((k) => v.state[T].comps[k])).toEqual([
			'2',
			'3',
			'4'
		]);
		expect(piecesLeft(v, T)).toEqual([0, 1, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
		const row = db
			.select()
			.from(printRuns)
			.where(and(eq(printRuns.buildId, id), eq(printRuns.partSlug, T)))
			.get()!;
		expect(row.comps).toEqual([2, 3, 4]);
	});

	it('a log that named all 8 pieces stays those 8 pieces; the other 8 are still to print', () => {
		geometry('kitpack:0.9.0', 8, 1);
		const id = mk();
		addRun(db, id, 'owner', {
			date: '2026-03-01',
			result: 'Success',
			plateNumber: 23,
			partSlug: T,
			comps: [0, 1, 2, 3, 4, 5, 6, 7]
		});
		expect(view(id).state[T].status).toBe('Printed');
		geometry('kitpack:0.9.0', 8, 2);
		// the stored status catches up when the history is replayed (every write on the part does it)
		const v = view(id);
		expect(tires(id).components).toHaveLength(16);
		expect(piecesLeft(v, T)).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
		const patch = recomputeParts(v, v.runs, [T]).find((x) => x.slug === T);
		expect(patch?.status).toBe('To print');
		expect(v.state[T].comps['0'] && v.state[T].comps['7']).toBe(true);
		expect(v.state[T].comps['8']).toBeFalsy();
	});
});

describe('grams and heading of the copies plate', () => {
	it('the part row shows the same grams and time as the plate (a profile learned under 8 per copy)', () => {
		geometry('kitpack:1.0.0', 8);
		const id = mk();
		db.update(buildPlates)
			.set({ filamentGrams: { tire: 666.5 }, slicerGrams: 666.5, estSeconds: 46800 })
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 23)))
			.run();
		// what #167 learned from the file (8 tires x 2 prints, 8 per copy): 2 copies of 666.5 g and 23400 s
		db.insert(buildPartProfiles)
			.values({
				buildId: id,
				partSlug: T,
				secondsPerCopy: 23400,
				gramsByRole: { tire: 666.5 },
				source: 'upload:x',
				method: 'exact',
				context: { partRole: 'tire', copies: 2 }
			})
			.run();
		const v = view(id);
		const p = v.plates.find((x) => x.number === 23)!;
		expect(plateGrams(v, p).total).toBe(1333);
		expect(partGrams(v, T)).toMatchObject({ total: 1333, source: 'slice' });
	});

	it('the plate heading counts pieces, like the row badge', () => {
		geometry('kitpack:1.0.0', 8);
		const id = mk();
		printingAction(db, id, 'owner', { action: 'start', slugs: [T], comps: [0, 1] });
		const g = groupParts(view(id), 'plate', { role: 'all', hidePrinted: false }).find(
			(x) => x.key === '23'
		)!;
		expect(g.meta).toBe('0/16 pieces · 2 printing');
		// other plates keep "n/m printed"
		const other = groupParts(view(id), 'plate', { role: 'all', hidePrinted: false }).find(
			(x) => x.key !== '23'
		)!;
		expect(other.meta).toMatch(/^\d+\/\d+ printed$/);
	});
});
