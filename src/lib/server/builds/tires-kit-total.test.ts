/**
 * Planner 4: the tires are planned for the kit's total (16) on every install. A kit-pack footprint counts one
 * print (8 copies); the arranger gets the total (`kitTotalsOf`, the number the build view shows) and plans
 * what a seed install plans: two plates of 8, 450.5 g per print, "n of 16". Plans of planner 3 and older
 * are unchanged, and arrangements stored by them are neither flagged stale nor rewritten.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { ArrangedPlate } from '#lib/domain/arrange.ts';
import { catalogPrinter } from '#lib/printers/catalog.ts';
import { printerFromCatalog } from '#lib/printers/printer.ts';
import { openDb, runMigrations, type Db } from '../db';
import * as schema from '../db/schema';
import {
	buildPlates,
	member,
	organization,
	templatePlateLayouts,
	templatePrintGeometry,
	templates,
	user
} from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { addRun } from './actions';
import { createBuild } from './create';
import { updateBuildDesign } from '../designs/mutate';
import {
	kitTotalsOf,
	loadFootprints,
	PLANNER_VERSION,
	planArrangement,
	planForBuild,
	signature,
	writePlan,
	type Plan
} from './arrange-plan';
import { buildArrangement } from './plates';
import { prepareExport } from '../threemf-export';
import { loadBuildView } from './view';

let db: Db;
let templateId: string;
const orgId = 'org1';
process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), 'tmt-tires-total-')), 'unused.db');
const T = 'tires';
const cc = printerFromCatalog(catalogPrinter('elegoo-centauri-carbon')!, 0);

/**
 * Migrating and seeding a database (the 17 template parts, their geometry and layouts) is the costly part of
 * a fresh start, and every test needs one. Do it once, serialize the seeded database, and let each test open
 * its own private copy of those bytes: no test sees another's changes, and nothing is left to wall-clock luck.
 */
let seeded: Buffer;
beforeAll(() => {
	const base = openDb(':memory:');
	runMigrations(base);
	seedTemplates(base, templateSeeds);
	const tid = base.select({ id: templates.id }).from(templates).get()!.id;
	base
		.insert(organization)
		.values({ id: orgId, name: 'Chapter', slug: 'chapter', createdAt: new Date() })
		.run();
	base.insert(user).values({ id: 'owner', name: 'Olive', email: 'o@example.test' }).run();
	base
		.insert(member)
		.values({
			id: 'm1',
			organizationId: orgId,
			userId: 'owner',
			role: 'owner',
			createdAt: new Date()
		})
		.run();
	const client = (base as unknown as { $client: Database.Database }).$client;
	seeded = client.serialize();
	client.close();
	seededTemplateId = tid;
});
let seededTemplateId: string;

/** A fresh, seeded database with the chapter, its owner and the template. */
function freshDb() {
	const client = new Database(seeded);
	client.pragma('foreign_keys = ON');
	db = drizzle(client, { schema }) as Db;
	templateId = seededTemplateId;
}

beforeEach(freshDb);

const mk = () =>
	createBuild(
		db,
		{ organizationId: orgId, templateId, designId: null, name: 'B', printer: cc },
		'owner'
	);
const view = (id: string) => loadBuildView(db, id, 'owner')!;
const rows = (id: string) =>
	db
		.select()
		.from(buildPlates)
		.where(eq(buildPlates.buildId, id))
		.orderBy(buildPlates.number)
		.all();
const snapshot = (id: string) => JSON.stringify(rows(id));

/** The tires' geometry row as a given source stores it: `copies` of the one piece, its note, its own runs. */
function geometry(note: string, copies: number, runs?: number) {
	const where = and(
		eq(templatePrintGeometry.templateId, templateId),
		eq(templatePrintGeometry.slug, T)
	);
	const fp = db.select().from(templatePrintGeometry).where(where).get()!.footprint as unknown as {
		pieces: { copies: number }[];
		runs?: number;
	};
	delete fp.runs;
	fp.pieces[0].copies = copies;
	if (runs) fp.runs = runs;
	db.update(templatePrintGeometry)
		.set({ footprint: fp as never, sourceNote: note })
		.where(where)
		.run();
}

/** The footprints as each install stores them. */
const SEED = () => undefined; // as seeded: copies 16, note 'seed'
const PACK_NO_RUNS = () => geometry('kitpack:1.0.0', 8); // kit plate runs 2 (template plates) -> 16
const PACK_RUNS_2 = () => geometry('kitpack:1.1.0', 8, 2);
const installs = {
	seed: SEED,
	'kit pack, no stored runs': PACK_NO_RUNS,
	'kit pack, runs 2': PACK_RUNS_2
};

/** How often the 256 layout (the one a Centauri Carbon build follows) prints the tires plate; the kit's other plates keep 2. */
function layoutTiresRuns(runs: number) {
	const l = db
		.select()
		.from(templatePlateLayouts)
		.where(
			and(eq(templatePlateLayouts.templateId, templateId), eq(templatePlateLayouts.key, 'xpa'))
		)
		.get()!;
	db.update(templatePlateLayouts)
		.set({ plates: l.plates.map((p) => (p.parts.includes(T) ? { ...p, runs } : p)) })
		.where(
			and(eq(templatePlateLayouts.templateId, templateId), eq(templatePlateLayouts.key, 'xpa'))
		)
		.run();
}

/** What the tires come to on a set of plates. */
function tiresOf(plates: ArrangedPlate[]) {
	const tp = plates.filter((p) => p.parts.includes(T));
	const grams = (p: ArrangedPlate) =>
		Math.round(Object.values(p.estGrams).reduce((a, b) => a + b, 0) * 10) / 10;
	return {
		plates: tp.map((p) => ({
			parts: p.parts,
			tires: p.items.filter((i) => i.slug === T).length,
			runs: p.runs,
			gramsPerPrint: grams(p)
		})),
		tires: tp.reduce((n, p) => n + p.items.filter((i) => i.slug === T).length * p.runs, 0),
		grams: Math.round(tp.reduce((g, p) => g + grams(p) * p.runs, 0) * 10) / 10,
		signature: signature(tp)
	};
}

const fallback = (id: string, version = PLANNER_VERSION) => {
	const v = view(id);
	return planArrangement(
		v,
		loadFootprints(db, templateId),
		null,
		undefined,
		null,
		version,
		kitTotalsOf(db, templateId)
	)!;
};
const kitPlan = (id: string, version = PLANNER_VERSION) =>
	planForBuild(db, view(id), loadFootprints(db, templateId), null, version)!;

const TWO_PLATES = [
	{ parts: [T], tires: 8, runs: 1, gramsPerPrint: 450.5 },
	{ parts: [T], tires: 8, runs: 1, gramsPerPrint: 450.5 }
];

/**
 * Each arranger run costs about 0.5-2 s on an idle machine and several times that on a loaded one (`mk`,
 * `kitPlan` and `fallback` each run the real arranger; measured with load averages of 15-45). One test per
 * install keeps every test to a few runs, and the 30 s test timeout (set for this file) is headroom for a busy machine, not an
 * allowance for slow code: a test that needs more than that is broken, not slow.
 */
vi.setConfig({ testTimeout: 30_000 });

const installEntries = Object.entries(installs);
const packEntries = installEntries.filter(([k]) => k !== 'seed');

/** What a seed install plans (kit layout printing the tires once): computed once, by whichever test needs it first. */
let seedBaseline:
	{ fallback: ReturnType<typeof tiresOf>; kit: ReturnType<typeof tiresOf> } | undefined;
function baselineOnce() {
	if (seedBaseline) return seedBaseline;
	beforeEachReset();
	layoutTiresRuns(1);
	const seedId = mk();
	return (seedBaseline = {
		fallback: tiresOf(fallback(seedId).result.plates),
		kit: tiresOf(kitPlan(seedId).result.plates)
	});
}

describe('planner 4 plans all 16 tires on every install', () => {
	for (const [name, setup] of installEntries)
		it(`the kit totals are what the build view counts: ${name}`, () => {
			setup();
			expect(kitTotalsOf(db, templateId).get(T)).toBe(16);
			expect(view(mk()).parts.find((p) => p.slug === T)!.copies).toBe(16);
		});

	// a layout that prints the tires plate once (the H series': all 16 on one plate) and the plain arranger
	it('kit layout printing the tires once and the fallback arranger: a seed install', () => {
		const seed = baselineOnce();
		// the kit layout keeps the tires alone on their plates
		expect(seed.kit.plates).toEqual(TWO_PLATES);
		expect(seed.kit.tires).toBe(16);
		expect(seed.kit.grams).toBe(901);
		// the plain arranger may put the harness (also TPU) on a tires plate: count the tires and the plates
		expect(seed.fallback.plates.map((p) => [p.tires, p.runs])).toEqual([
			[8, 1],
			[8, 1]
		]);
		expect(seed.fallback.tires).toBe(16);
	});

	for (const [name, setup] of packEntries)
		it(`kit layout printing the tires once and the fallback arranger: the same plates on a seed and on ${name}`, () => {
			const seed = baselineOnce();
			beforeEachReset();
			layoutTiresRuns(1);
			setup();
			const id = mk();
			const kit = kitPlan(id).result.plates;
			expect(tiresOf(kit), name).toEqual(seed.kit);
			expect(tiresOf(fallback(id).result.plates), name).toEqual(seed.fallback);
			// nothing else moved: the other plates are the ones planner 3 plans
			const rest = (pl: ArrangedPlate[]) => signature(pl.filter((p) => !p.parts.includes(T)));
			expect(rest(kit), name).toBe(rest(kitPlan(id, 3).result.plates));
		});

	it('what the version 3 planner made of the same kit pack install: one plate of 8, 901 g', () => {
		layoutTiresRuns(1);
		PACK_NO_RUNS();
		const id = mk();
		const old = tiresOf(kitPlan(id, 3).result.plates);
		expect(old.plates).toEqual([{ parts: [T], tires: 8, runs: 1, gramsPerPrint: 901 }]);
		expect(old.tires).toBe(8);
		expect(tiresOf(fallback(id, 3).result.plates).tires).toBe(8);
	});
});

describe('what stays as it was', () => {
	for (const [name, setup] of [
		['no stored runs', PACK_NO_RUNS],
		['runs 2', PACK_RUNS_2]
	] as const)
		it(`a kit layout whose tires plate prints twice: one plate of 8, runs 2, 450.5 g per print (kit pack, ${name})`, () => {
			setup();
			const id = mk();
			const plan = kitPlan(id).result;
			const t = tiresOf(plan.plates);
			expect(t.plates).toEqual([{ parts: [T], tires: 8, runs: 2, gramsPerPrint: 450.5 }]);
			expect(t.tires).toBe(16);
			expect(t.grams).toBe(901);
			expect(JSON.stringify(plan)).toBe(JSON.stringify(kitPlan(id, 3).result));
		});

	for (const runs of [1, 2])
		it(`a seed install plans the same under 3 and 4 (kit layout of runs ${runs}, and the fallback)`, () => {
			layoutTiresRuns(runs);
			const id = mk();
			const k4 = kitPlan(id).result;
			const k3 = kitPlan(id, 3).result;
			expect(JSON.stringify(k4), `kit layout, runs ${runs}`).toBe(JSON.stringify(k3));
			expect(JSON.stringify(fallback(id).result), `fallback, runs ${runs}`).toBe(
				JSON.stringify(fallback(id, 3).result)
			);
			expect(signature(k4.plates)).toBe(signature(k3.plates));
		});

	it('planner 3 and older never get the total, whatever is passed', () => {
		layoutTiresRuns(1);
		PACK_NO_RUNS();
		const id = mk();
		const v = view(id);
		const fp = loadFootprints(db, templateId);
		const totals = kitTotalsOf(db, templateId);
		const a = planArrangement(v, fp, null, undefined, null, 3, totals)!;
		const b = planArrangement(v, fp, null, undefined, null, 3)!;
		expect(JSON.stringify(a.result)).toBe(JSON.stringify(b.result));
		expect(tiresOf(a.result.plates).tires).toBe(8);
	});

	it('a part with a quantity of its own never gets a kit total', () => {
		PACK_NO_RUNS();
		layoutTiresRuns(1);
		const id = mk();
		const v = view(id);
		const tires = v.parts.find((p) => p.slug === T)!;
		const withQty = { ...v, parts: v.parts.map((p) => (p === tires ? { ...p, qty: 2 } : p)) };
		const plan = planArrangement(
			withQty,
			loadFootprints(db, templateId),
			null,
			undefined,
			null,
			PLANNER_VERSION,
			kitTotalsOf(db, templateId)
		)!;
		const none = planArrangement(
			withQty,
			loadFootprints(db, templateId),
			null,
			undefined,
			null,
			3
		)!;
		expect(JSON.stringify(plan.result)).toBe(JSON.stringify(none.result));
	});
});

/** Start the next install from a fresh, seeded database (`beforeEach` already gives each test one). */
const beforeEachReset = freshDb;

// ---- stored arrangements

/** Store a plan as the build's plates without a planner version (what builds made long ago have). */
function storeWithoutVersion(id: string, plan: Plan) {
	writePlan(db, id, plan);
	for (const r of rows(id))
		db.update(buildPlates)
			.set({
				arrangement: Object.fromEntries(
					Object.entries(r.arrangement!).filter(([k]) => k !== 'v')
				) as never
			})
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, r.number)))
			.run();
}

/** A kit-pack build whose tires plate prints once, stored in the shape of an older planner (one plate of 8). */
function oldBuild(stored: 'v2' | 'v3' | 'none') {
	layoutTiresRuns(1);
	PACK_NO_RUNS();
	const id = mk();
	const fp = loadFootprints(db, templateId);
	if (stored === 'v3') writePlan(db, id, kitPlan(id, 3), 3);
	else if (stored === 'v2') writePlan(db, id, kitPlan(id, 2), 2);
	else storeWithoutVersion(id, planArrangement(view(id), fp, null, undefined, 'legacy')!);
	return id;
}

describe('arrangements stored by older planners on a kit-pack install', () => {
	for (const stored of ['v2', 'v3', 'none'] as const)
		for (const started of [false, true]) {
			if (stored !== 'v3' && started) continue;
			it(`stored ${stored}${started ? ', build started' : ''}: not stale, not rewritten, one plate of 8 stays`, () => {
				const id = oldBuild(stored);
				if (started)
					addRun(db, id, 'owner', {
						date: '2026-03-01',
						result: 'Success',
						partSlug: 'handle-left',
						grams: 5
					});
				const before = snapshot(id);
				const stamped = rows(id).map((r) => (r.arrangement as { v?: number }).v);
				expect(
					stamped.every((x) => x === (stored === 'none' ? undefined : Number(stored[1])))
				).toBe(true);
				const info = buildArrangement(db, id, 'owner');
				expect(info.stale).toBe(false);
				expect(snapshot(id)).toBe(before); // reading never rewrites
				expect(tiresOf(info.plates).plates.map((p) => p.tires)).toEqual(
					stored === 'none' ? expect.any(Array) : [8]
				);
				// and the file for the slicer takes the stored plates, not a re-plan
				const exported = prepareExport(db, id, 'owner', { flavor: 'plain' } as never);
				expect(exported.plan.warnings.map((w) => w.code)).not.toContain('arrangement');
				expect(snapshot(id)).toBe(before);
			});
		}

	it('a stored v3 arrangement still goes stale for a real reason (a recolor)', () => {
		const id = oldBuild('v3');
		expect(buildArrangement(db, id, 'owner').stale).toBe(false);
		// a started build keeps its plates; the colour change makes the v3 comparison differ
		addRun(db, id, 'owner', {
			date: '2026-03-01',
			result: 'Success',
			partSlug: 'handle-left',
			grams: 5
		});
		const before = snapshot(id);
		updateBuildDesign(db, id, 'owner', { partRoles: { 'seat-back-top': 'accent' } });
		expect(snapshot(id)).toBe(before);
		expect(buildArrangement(db, id, 'owner').stale).toBe(true);
	});

	it('the version 3 compare is what keeps it fresh: the version 4 plan would differ', () => {
		const id = oldBuild('v3');
		expect(signature(kitPlan(id).result.plates)).not.toBe(signature(kitPlan(id, 3).result.plates));
	});
});

describe('a build that re-arranges by itself ends on planner 4', () => {
	it('unstarted: a recolor re-arranges a stored v3 build to v4, two tires plates of 8', () => {
		const id = oldBuild('v3');
		expect(tiresOf(buildArrangement(db, id, 'owner').plates).plates).toHaveLength(1);
		updateBuildDesign(db, id, 'owner', { partRoles: { 'seat-back-top': 'accent' } });
		const now = rows(id);
		expect(now.every((r) => (r.arrangement as { v?: number }).v === PLANNER_VERSION)).toBe(true);
		const t = tiresOf(buildArrangement(db, id, 'owner').plates);
		expect(t.plates).toEqual(TWO_PLATES);
		expect(t.tires).toBe(16);
		expect(t.grams).toBe(901);
		expect(buildArrangement(db, id, 'owner').stale).toBe(false);
	});

	it('started: the stored plan stays', () => {
		const id = oldBuild('v3');
		addRun(db, id, 'owner', {
			date: '2026-03-01',
			result: 'Success',
			partSlug: 'handle-left',
			grams: 5
		});
		const before = snapshot(id);
		updateBuildDesign(db, id, 'owner', { partRoles: { 'seat-back-top': 'accent' } });
		expect(snapshot(id)).toBe(before);
		expect(rows(id).every((r) => (r.arrangement as { v?: number }).v === 3)).toBe(true);
	});

	it('a new build on a kit-pack install is planned by 4', () => {
		layoutTiresRuns(1);
		PACK_NO_RUNS();
		const id = mk();
		expect(rows(id).every((r) => (r.arrangement as { v?: number }).v === PLANNER_VERSION)).toBe(
			true
		);
		expect(tiresOf(buildArrangement(db, id, 'owner').plates).plates).toEqual(TWO_PLATES);
		expect(buildArrangement(db, id, 'owner').stale).toBe(false);
	});
});
