import { beforeEach, describe, expect, it } from 'vitest';
import { and, count, eq } from 'drizzle-orm';
import { ApiError, buildAccess } from '../access';
import { openDb, runMigrations, type Db } from '../db';
import {
	activity,
	buildFilaments,
	buildParts,
	buildPlates,
	colorDesigns,
	member,
	organization,
	templates,
	user
} from '../db/schema';
import { onBuildEvents } from './test-helpers';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import {
	addRun,
	deleteBuild,
	deleteRun,
	printingAction,
	setPartStatus,
	undoRun,
	updateBuild,
	updateFilament,
	updateRun
} from './actions';
import { createBuild } from './create';
import { loadBuildView } from './view';

let db: Db;
let templateId: string;
let orgId: string;

function addUser(id: string) {
	db.insert(user)
		.values({ id, name: `User ${id}`, email: `${id}@example.test` })
		.run();
}
function addMember(userId: string, role: string) {
	db.insert(member)
		.values({ id: `m-${userId}`, organizationId: orgId, userId, role, createdAt: new Date() })
		.run();
}

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	orgId = 'org1';
	db.insert(organization)
		.values({ id: orgId, name: 'Chapter', slug: 'chapter', createdAt: new Date() })
		.run();
	for (const u of ['owner', 'editor', 'viewer', 'outsider']) addUser(u);
	addMember('owner', 'owner');
	addMember('editor', 'editor');
	addMember('viewer', 'viewer');
});

const mk = (designId: string | null = null) =>
	createBuild(db, { organizationId: orgId, templateId, designId, name: 'Build A' }, 'owner');

describe('createBuild', () => {
	it('copies parts, plates and filaments from the template', () => {
		const tpl = templateSeeds[0];
		const id = mk();
		const n = (t: typeof buildParts | typeof buildPlates | typeof buildFilaments) =>
			db.select({ n: count() }).from(t).where(eq(t.buildId, id)).get()!.n;
		expect(n(buildParts)).toBe(tpl.parts.length);
		expect(n(buildPlates)).toBe(tpl.plates.length);
		expect(n(buildFilaments)).toBe(tpl.filamentRoles.length);
		expect(tpl.parts.length).toBe(41);
		expect(tpl.plates.length).toBe(24);
		expect(tpl.filamentRoles.length).toBe(4);
	});

	it('applies design overrides and part roles', () => {
		const d = db.select().from(colorDesigns).get()!;
		const id = mk(d.id);
		const view = loadBuildView(db, id, 'owner')!;
		for (const r of d.roles) {
			const f = view.filaments.find((x) => x.key === r.key)!;
			expect([f.name, f.material, f.hex]).toEqual([r.name, r.material, r.hex]);
			expect(f.spools).toBe(0);
			expect(f.recommendedSpools).toBeGreaterThan(0);
		}
		for (const [slug, role] of Object.entries(d.partRoles)) {
			expect(view.parts.find((p) => p.slug === slug)!.role).toBe(role);
		}
	});

	it('rejects viewers and non-members', () => {
		const input = { organizationId: orgId, templateId, designId: null, name: 'x' };
		expect(() => createBuild(db, input, 'viewer')).toThrow(ApiError);
		expect(() => createBuild(db, input, 'outsider')).toThrow(ApiError);
	});
});

describe('loadBuildView', () => {
	it('is null for non-members, canEdit false for viewers', () => {
		const id = mk();
		expect(loadBuildView(db, id, 'outsider')).toBeNull();
		expect(buildAccess(db, id, 'outsider')).toBeNull();
		const v = loadBuildView(db, id, 'viewer')!;
		expect(v.role).toBe('viewer');
		expect(v.canEdit).toBe(false);
		expect(loadBuildView(db, id, 'editor')!.canEdit).toBe(true);
		expect(Object.keys(v.state)).toHaveLength(33);
		expect(v.members).toHaveLength(3);
	});
});

describe('mutations', () => {
	it('rejects viewers (403) and non-members (404), allows editors', () => {
		const id = mk();
		const slug = loadBuildView(db, id, 'owner')!.parts[0].slug;
		const status = (u: string) => () => setPartStatus(db, id, u, slug, { status: 'Printing' });
		expect(status('viewer')).toThrowError(expect.objectContaining({ status: 403 }));
		expect(status('outsider')).toThrowError(expect.objectContaining({ status: 404 }));
		status('editor')();
		expect(loadBuildView(db, id, 'owner')!.state[slug].status).toBe('Printing');
		const acts = db.select().from(activity).where(eq(activity.buildId, id)).all();
		expect(acts.map((a) => a.kind)).toContain('part.status');
	});

	it('emits an event per mutation', () => {
		const id = mk();
		const events = onBuildEvents(id);
		const slug = loadBuildView(db, id, 'owner')!.parts[0].slug;
		setPartStatus(db, id, 'editor', slug, { status: 'Printed' });
		expect(events).toHaveLength(1);
		expect(events[0]).toMatchObject({ type: 'changed', kind: 'part.status', by: 'User editor' });
	});

	it('restores a printed date only when going back to Printed, validated, editor only', () => {
		const id = mk();
		const slug = loadBuildView(db, id, 'owner')!.parts[0].slug;
		const st = () => loadBuildView(db, id, 'owner')!.state[slug];
		setPartStatus(db, id, 'editor', slug, { status: 'Printed', printedOn: '2026-01-02' });
		expect(st().printedOn).toBe('2026-01-02');
		const bad = (body: object) => () => setPartStatus(db, id, 'editor', slug, body);
		setPartStatus(db, id, 'editor', slug, { status: 'To print' });
		expect(st().printedOn).toBeNull();
		expect(bad({ status: 'Printed', printedOn: '2999-01-01' })).toThrowError(
			expect.objectContaining({ status: 400 })
		);
		expect(bad({ status: 'Printed', printedOn: '0000-01-01' })).toThrowError(
			expect.objectContaining({ status: 400 })
		);
		expect(bad({ status: 'Printed', printedOn: '2019-12-31' })).toThrowError(
			expect.objectContaining({ status: 400 })
		);
		expect(bad({ status: 'Printed', printedOn: 'yesterday' })).toThrowError(
			expect.objectContaining({ status: 400 })
		);
		expect(bad({ status: 'Printing', printedOn: '2026-01-02' })).toThrowError(
			expect.objectContaining({ status: 400 })
		);
		expect(() =>
			setPartStatus(db, id, 'viewer', slug, { status: 'Printed', printedOn: '2026-01-02' })
		).toThrowError(expect.objectContaining({ status: 403 }));
		expect(st().status).toBe('To print');
	});

	it('validates input', () => {
		const id = mk();
		expect(() => setPartStatus(db, id, 'owner', 'nope', { status: 'Printed' })).toThrow(ApiError);
		expect(() => setPartStatus(db, id, 'owner', 'x', { status: 'Bogus' })).toThrow(ApiError);
		expect(() => updateBuild(db, id, 'owner', { phase: 'nope' })).toThrow(ApiError);
		updateBuild(db, id, 'editor', { phase: 'printing', name: 'Renamed' });
		expect(loadBuildView(db, id, 'owner')!.build).toMatchObject({
			phase: 'printing',
			name: 'Renamed'
		});
	});

	it('build details record only fields that really changed', () => {
		const id = mk();
		const rows = () =>
			db
				.select()
				.from(activity)
				.where(eq(activity.buildId, id))
				.all()
				.filter((a) => a.kind === 'build.update');
		// empty to empty ('' vs null) is no change: no activity row, nothing cleared
		updateBuild(db, id, 'owner', { recipient: '', hospital: '  ', deliveryDate: null });
		expect(rows()).toHaveLength(0);
		// a real change records only that field
		updateBuild(db, id, 'owner', { recipient: 'Sam', hospital: '', deliveryDate: null });
		expect(rows()).toHaveLength(1);
		expect(rows()[0].payload).toEqual({ recipient: 'Sam' });
		// same value again: nothing new
		updateBuild(db, id, 'owner', { recipient: 'Sam', name: 'Build A' });
		expect(rows()).toHaveLength(1);
		// really clearing it is recorded
		updateBuild(db, id, 'owner', { recipient: '' });
		expect(rows()).toHaveLength(2);
		expect(rows()[1].payload).toEqual({ recipient: null });
	});

	it('filament spools accept fractions, round to 0.01 and reject bad values', () => {
		const id = mk();
		const spools = () =>
			loadBuildView(db, id, 'owner')!.filaments.find((f) => f.key === 'primary')!.spools;
		updateFilament(db, id, 'editor', 'primary', { spools: 4.5 });
		expect(spools()).toBe(4.5);
		updateFilament(db, id, 'editor', 'primary', { spools: 2.346 });
		expect(spools()).toBe(2.35);
		const act = db.select().from(activity).where(eq(activity.kind, 'filament.spools')).all();
		expect(act).toHaveLength(2);
		for (const bad of [-1, 100, 'abc', null, NaN])
			expect(() => updateFilament(db, id, 'editor', 'primary', { spools: bad })).toThrow(ApiError);
		expect(spools()).toBe(2.35);
		expect(() => updateFilament(db, id, 'viewer', 'primary', { spools: 1 })).toThrowError(
			expect.objectContaining({ status: 403 })
		);
	});

	it('a material change that parts on the slot cannot take is refused; others pass', () => {
		const id = mk();
		const slot = () => loadBuildView(db, id, 'owner')!.filaments.find((f) => f.key === 'primary')!;
		const n = db.select().from(activity).where(eq(activity.buildId, id)).all().length;
		let err: unknown;
		try {
			updateFilament(db, id, 'editor', 'primary', { material: 'TPU 95A' });
		} catch (e) {
			err = e;
		}
		expect(err).toBeInstanceOf(ApiError);
		expect((err as ApiError).status).toBe(400);
		expect((err as ApiError).message).toMatch(/cannot take .* needs PETG/);
		// a material-only request names the slot's current filament
		expect((err as ApiError).message.startsWith(`${slot().name} (TPU 95A) cannot take `)).toBe(
			true
		);
		// a pick that also sends a name names the filament being picked
		try {
			updateFilament(db, id, 'editor', 'primary', { name: 'Bendy', material: 'TPU 95A' });
			err = undefined;
		} catch (e) {
			err = e;
		}
		expect((err as ApiError).status).toBe(400);
		expect((err as ApiError).message.startsWith('Bendy (TPU 95A) cannot take ')).toBe(true);
		expect(slot().material).toBe('PETG');
		expect(db.select().from(activity).where(eq(activity.buildId, id)).all()).toHaveLength(n);
		// same material family, a name change and a hex change all pass
		updateFilament(db, id, 'editor', 'primary', { material: 'PETG-CF', name: 'Carbon' });
		updateFilament(db, id, 'editor', 'primary', { material: slot().material, hex: '#123456' });
		expect(slot().material).toBe('PETG-CF');
	});

	it('printing start/stop round-trips', () => {
		const id = mk();
		const slug = loadBuildView(db, id, 'owner')!.parts[0].slug;
		printingAction(db, id, 'owner', { action: 'start', slugs: [slug] });
		expect(loadBuildView(db, id, 'owner')!.state[slug].status).toBe('Printing');
		printingAction(db, id, 'owner', { action: 'setEstimate', slugs: [slug], seconds: 3600 });
		expect(loadBuildView(db, id, 'owner')!.state[slug].runEstSeconds).toBe(3600);
		printingAction(db, id, 'owner', { action: 'stop', slugs: [slug] });
		expect(loadBuildView(db, id, 'owner')!.state[slug].status).toBe('To print');
	});

	it('records the printer on a start and on a run edit', () => {
		const id = mk();
		const v0 = loadBuildView(db, id, 'owner')!;
		const slug = v0.parts[0].slug;
		printingAction(db, id, 'owner', {
			action: 'start',
			slugs: [slug],
			printer: ' Garage printer '
		});
		const v1 = loadBuildView(db, id, 'owner')!;
		const row = v1.activity.find((a) => a.kind === 'printing.start')!;
		expect(row.payload.printer).toBe('Garage printer');
		expect(() =>
			printingAction(db, id, 'owner', { action: 'start', slugs: [slug], printer: 5 })
		).toThrow(ApiError);
		const { runId } = addRun(db, id, 'owner', {
			plateNumber: null,
			partSlug: slug,
			date: '2026-01-02',
			result: 'Success',
			grams: 1,
			hours: 1,
			printer: 'Garage printer',
			note: ''
		});
		updateRun(db, id, 'owner', runId, { printer: null });
		expect(loadBuildView(db, id, 'owner')!.runs.find((r) => r.id === runId)!.printer).toBeNull();
	});

	it('marks plate parts Printed after the required successful runs', () => {
		const id = mk();
		// the kit's only two-run plate is the tires (read as one run of copies): make plate 1 a two-run plate
		db.update(buildPlates)
			.set({ runs: 2 })
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 1)))
			.run();
		const v0 = loadBuildView(db, id, 'owner')!;
		const plate = v0.plates.find((p) => p.runs === 2 && !p.perPartRuns && p.parts.length)!;
		const log = () =>
			addRun(db, id, 'editor', {
				plateNumber: plate.number,
				partSlug: null,
				partSlugs: null,
				date: '2026-01-02',
				result: 'Success',
				grams: 100,
				hours: 2,
				printer: 'P1',
				note: ''
			});
		log();
		let v = loadBuildView(db, id, 'owner')!;
		expect(v.state[plate.parts[0]].status).toBe('Printing');
		expect(v.runs).toHaveLength(1);
		expect(v.runs[0].userName).toBe('User editor');
		log();
		v = loadBuildView(db, id, 'owner')!;
		for (const s of plate.parts) expect(v.state[s].status).toBe('Printed');
		expect(() =>
			addRun(db, id, 'viewer', { plateNumber: plate.number, date: '2026-01-02', result: 'Success' })
		).toThrowError(expect.objectContaining({ status: 403 }));
	});

	it('only owners can delete a build', () => {
		const id = mk();
		expect(() => deleteBuild(db, id, 'editor')).toThrowError(
			expect.objectContaining({ status: 403 })
		);
		deleteBuild(db, id, 'owner');
		expect(loadBuildView(db, id, 'owner')).toBeNull();
	});
});

describe('some parts of a plate', () => {
	it('start as one print (one activity row), log as one run marking exactly those parts', () => {
		const id = mk();
		const v0 = loadBuildView(db, id, 'owner')!;
		const plate = v0.plates.find((p) => !p.perPartRuns && p.runs <= 1 && p.parts.length >= 3)!;
		const [a, b, c] = plate.parts;
		const rows = (v: typeof v0) => v.activity.filter((r) => r.kind === 'printing.start');
		printingAction(db, id, 'owner', { action: 'start', slugs: [a, b] });
		const v1 = loadBuildView(db, id, 'owner')!;
		expect(rows(v1)).toHaveLength(1);
		expect(rows(v1)[0].payload.slugs).toEqual([a, b]);
		expect([a, b, c].map((s) => v1.state[s].status)).toEqual(['Printing', 'Printing', 'To print']);
		// both share one start time: they went on the printer together
		expect(v1.state[a].startedAt).toBe(v1.state[b].startedAt);
		const { runId } = addRun(db, id, 'owner', {
			plateNumber: plate.number,
			partSlugs: [a, b],
			date: '2026-01-02',
			result: 'Success',
			grams: 30,
			hours: 2,
			note: ''
		});
		const v2 = loadBuildView(db, id, 'owner')!;
		expect([a, b, c].map((s) => v2.state[s].status)).toEqual(['Printed', 'Printed', 'To print']);
		expect(v2.runs.find((r) => r.id === runId)!.partSlugs).toEqual([a, b]);
		// the rest of the plate is still trackable on its own
		printingAction(db, id, 'owner', { action: 'start', slugs: [c] });
		const v3 = loadBuildView(db, id, 'owner')!;
		expect(v3.state[c].status).toBe('Printing');
		expect(v3.state[a].status).toBe('Printed');
	});
});

describe('undoRun', () => {
	it('deletes the run and restores the snapshot, only for parts the run touches', () => {
		const id = mk();
		const view0 = loadBuildView(db, id, 'owner')!;
		const slug = view0.parts[0].slug;
		const other = view0.parts.find((p) => p.slug !== slug)!.slug;
		printingAction(db, id, 'owner', { action: 'start', slugs: [slug] });
		const before = loadBuildView(db, id, 'owner')!.state[slug];
		const snap = {
			slug,
			status: before.status,
			startedAt: before.startedAt,
			printedOn: before.printedOn,
			runEstSeconds: before.runEstSeconds,
			comps: before.comps
		};
		const { runId } = addRun(db, id, 'owner', {
			plateNumber: null,
			partSlug: slug,
			date: '2026-01-01',
			result: 'Success',
			grams: 10,
			hours: 1,
			note: ''
		});
		expect(loadBuildView(db, id, 'owner')!.state[slug].status).toBe('Printed');

		expect(() => undoRun(db, id, 'owner', runId, { parts: [{ ...snap, slug: other }] })).toThrow(
			ApiError
		);
		expect(() => undoRun(db, id, 'viewer', runId, { parts: [snap] })).toThrow(ApiError);
		undoRun(db, id, 'owner', runId, { parts: [snap] });
		const after = loadBuildView(db, id, 'owner')!;
		expect(after.runs).toHaveLength(0);
		expect(after.state[slug].status).toBe('Printing');
		expect(after.state[slug].startedAt).toBe(before.startedAt);
		expect(after.activity[0].kind).toBe('run.undo');
	});
});

describe('editing and deleting past print logs', () => {
	const logPart = (id: string, slug: string) =>
		addRun(db, id, 'editor', {
			plateNumber: null,
			partSlug: slug,
			date: '2026-01-02',
			result: 'Success',
			grams: 10,
			hours: 1,
			note: 'first'
		}).runId;
	const lastAct = (id: string) =>
		db.select().from(activity).where(eq(activity.buildId, id)).all().at(-1)!;

	it('deleteRun recomputes the part and records it; viewers get 403', () => {
		const id = mk();
		const slug = loadBuildView(db, id, 'owner')!.parts[0].slug;
		const runId = logPart(id, slug);
		expect(loadBuildView(db, id, 'owner')!.state[slug]).toMatchObject({ status: 'Printed' });
		expect(() => deleteRun(db, id, 'viewer', runId)).toThrowError(
			expect.objectContaining({ status: 403 })
		);
		deleteRun(db, id, 'editor', runId);
		const v = loadBuildView(db, id, 'owner')!;
		expect(v.runs).toHaveLength(0);
		expect(v.state[slug]).toMatchObject({ status: 'To print', printedOn: null });
		const a = lastAct(id);
		expect(a.kind).toBe('run.delete');
		expect(a.payload).toMatchObject({
			recomputed: [{ slug, from: 'Printed', to: 'To print' }]
		});
	});

	it('deleteRun with recompute false leaves statuses alone', () => {
		const id = mk();
		const slug = loadBuildView(db, id, 'owner')!.parts[0].slug;
		const runId = logPart(id, slug);
		const events = onBuildEvents(id);
		deleteRun(db, id, 'editor', runId, { recompute: false });
		const v = loadBuildView(db, id, 'owner')!;
		expect(v.runs).toHaveLength(0);
		expect(v.state[slug].status).toBe('Printed');
		expect(lastAct(id).payload).toMatchObject({ recomputed: [] });
		expect(events.at(-1)).toMatchObject({ kind: 'run.delete' });
	});

	it('updateRun: Success to Failed gives Reprint; grams/note edits do not touch statuses', () => {
		const id = mk();
		const slug = loadBuildView(db, id, 'owner')!.parts[0].slug;
		const runId = logPart(id, slug);
		expect(() => updateRun(db, id, 'viewer', runId, { note: 'x' })).toThrowError(
			expect.objectContaining({ status: 403 })
		);
		expect(() => updateRun(db, id, 'editor', runId, { result: 'Bogus' })).toThrow(ApiError);
		expect(() => updateRun(db, id, 'editor', 'nope', { note: 'x' })).toThrowError(
			expect.objectContaining({ status: 404 })
		);
		updateRun(db, id, 'editor', runId, { grams: 55, note: 'edited' });
		let v = loadBuildView(db, id, 'owner')!;
		expect(v.runs[0]).toMatchObject({ grams: 55, note: 'edited' });
		expect(v.state[slug].status).toBe('Printed');
		expect(lastAct(id)).toMatchObject({ kind: 'run.update' });

		updateRun(db, id, 'editor', runId, { result: 'Failed' });
		v = loadBuildView(db, id, 'owner')!;
		expect(v.state[slug]).toMatchObject({ status: 'Reprint', printedOn: null });
		expect(lastAct(id).payload).toMatchObject({
			result: 'Failed',
			recomputed: [{ slug, from: 'Printed', to: 'Reprint' }]
		});
	});
});
