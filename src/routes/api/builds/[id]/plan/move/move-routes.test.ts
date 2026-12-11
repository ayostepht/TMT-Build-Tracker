import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb, runMigrations } from '#lib/server/db/index.ts';
import {
	activity,
	buildPlatePlans,
	member,
	organization,
	printers,
	templates,
	user
} from '#lib/server/db/schema.ts';
import { templateSeeds } from '#lib/server/seed/index.ts';
import { seedTemplates } from '#lib/server/seed/run.ts';
import { createBuild } from '#lib/server/builds/create.ts';
import { loadBuildView } from '#lib/server/builds/view.ts';
import { planUnitsCacheSize, workspacePlanUnitsCached } from '#lib/server/builds/plan-units.ts';
import { savePrinterSchedule } from '#lib/server/org-settings.ts';
import { POST as MOVE } from './+server.ts';
import { POST as UNPIN } from '../unpin/+server.ts';
import { subscribeBuildEvents } from '#lib/server/events.ts';
import { POST as SWAP } from '../swap/+server.ts';
import { PUT as ASSIGN } from '../assign/+server.ts';

// Print planner, manual moves: access (401/404/403), validation (400), confirm (409), the stored place
// (pin_pos, pin_after), unpin, swap across two builds, drafts, activity rows.

const ev = (as: string | null, id: string, body: unknown) =>
	({
		request: new Request('http://x.test/api', {
			method: 'POST',
			body: JSON.stringify(body),
			headers: { 'content-type': 'application/json' }
		}),
		locals: { user: as ? { id: as } : null },
		params: { id },
		url: new URL('http://x.test/api')
	}) as never;
const call = async (p: Promise<Response> | Response) => {
	const r = await p;
	return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};

let b1 = '';
let b2 = '';
let other = '';
let draft = '';
let plates1: number[] = [];
let plates2: number[] = [];

beforeAll(() => {
	vi.stubEnv('DATABASE_URL', join(mkdtempSync(join(tmpdir(), 'tmt-move-')), 'tmt.db'));
	const db = getDb();
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	const templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	for (const o of ['org1', 'org2'])
		db.insert(organization).values({ id: o, name: o, slug: o, createdAt: new Date() }).run();
	for (const id of ['owner', 'editor', 'viewer', 'out', 'solo']) {
		db.insert(user)
			.values({ id, name: id, email: `${id}@example.test` })
			.run();
		const org = id === 'solo' ? 'org2' : id === 'out' ? null : 'org1';
		if (org)
			db.insert(member)
				.values({
					id: `m-${id}`,
					organizationId: org,
					userId: id,
					role: id === 'solo' ? 'owner' : id,
					createdAt: new Date()
				})
				.run();
	}
	for (const [id, org, name] of [
		['p1', 'org1', 'Garage'],
		['p2', 'org1', 'Bench'],
		['px', 'org2', 'Elsewhere']
	])
		db.insert(printers)
			.values({ id, organizationId: org, name, kind: 'manual', host: 'manual' })
			.run();
	const mk = (name: string, kind?: string, org = 'org1', as = 'owner') =>
		createBuild(db, { organizationId: org, templateId, designId: null, name, kind } as never, as);
	b1 = mk('One');
	b2 = mk('Two');
	draft = mk('Draft', 'draft');
	other = mk('Other', undefined, 'org2', 'solo');
	plates1 = loadBuildView(db, b1, 'owner')!.plates.map((p) => p.number);
	plates2 = loadBuildView(db, b2, 'owner')!.plates.map((p) => p.number);
});

const rowsOf = (id: string) =>
	getDb().select().from(buildPlatePlans).where(eq(buildPlatePlans.buildId, id)).all();
const acts = (id: string, kind: string) =>
	getDb()
		.select()
		.from(activity)
		.where(eq(activity.buildId, id))
		.all()
		.filter((a) => a.kind === kind);

describe('POST /plan/move', () => {
	it('refuses anonymous (401), outsiders and other workspaces (404), viewers (403)', async () => {
		const body = { plate: plates1[0], printerId: 'p1', confirm: true };
		expect((await call(MOVE(ev(null, b1, body)))).status).toBe(401);
		expect((await call(MOVE(ev('out', b1, body)))).status).toBe(404);
		expect((await call(MOVE(ev('solo', b1, body)))).status).toBe(404);
		expect((await call(MOVE(ev('owner', 'nope', body)))).status).toBe(404);
		expect((await call(MOVE(ev('viewer', b1, body)))).status).toBe(403);
		expect(rowsOf(b1)).toHaveLength(0);
	});

	it('validates the body with 400 and a printer of another workspace with 404', async () => {
		const bad: unknown[] = [
			null,
			{},
			{ plate: 9999, printerId: 'p1' },
			{ plate: 'x', printerId: 'p1' },
			{ plate: plates1[0] },
			{ plate: plates1[0], printerId: 5 },
			{ plate: plates1[0], printerId: 'p1', after: 'x' },
			{ plate: plates1[0], printerId: 'p1', after: { buildId: b1 } },
			{ plate: plates1[0], printerId: 'p1', after: { buildId: b1, unitKey: '../../x' } },
			{ plate: plates1[0], printerId: 'p1', after: { buildId: other, unitKey: '1:1' } },
			{ plate: plates1[0], printerId: 'p1', after: { buildId: b1, unitKey: `${plates1[0]}:1` } },
			{ plate: plates1[0], printerId: 'p1', confirm: 'yes' }
		];
		for (const b of bad) expect((await call(MOVE(ev('owner', b1, b)))).status).toBe(400);
		expect(
			(await call(MOVE(ev('owner', b1, { plate: plates1[0], printerId: 'px', confirm: true }))))
				.status
		).toBe(404);
		expect(rowsOf(b1)).toHaveLength(0);
	});

	it('refuses a draft with 400', async () => {
		const n = loadBuildView(getDb(), draft, 'owner')!.plates[0]?.number ?? 1;
		expect(
			(await call(MOVE(ev('owner', draft, { plate: n, printerId: 'p1', confirm: true })))).status
		).toBe(400);
	});

	it('asks for confirmation when something is only a warning (409), then moves it', async () => {
		const body = { plate: plates1[0], printerId: 'p1' };
		const first = await call(MOVE(ev('editor', b1, body)));
		// a manual printer has no bed size: warned, not refused
		expect(first.status).toBe(409);
		expect(first.body.code).toBe('move-needs-confirm');
		expect(Array.isArray(first.body.issues)).toBe(true);
		expect(rowsOf(b1)).toHaveLength(0);
		const done = await call(MOVE(ev('editor', b1, { ...body, confirm: true })));
		expect(done.status).toBe(200);
		expect(done.body.warnings).toEqual(first.body.issues);
		const r = rowsOf(b1);
		expect(r).toHaveLength(1);
		expect(r[0]).toMatchObject({ printerId: 'p1', pinned: true, pinPos: 0, pinAfter: null });
		const v = loadBuildView(getDb(), b1, 'owner')!;
		const pl = v.plates.find((p) => p.number === plates1[0])!;
		expect(pl).toMatchObject({ plannedPrinterId: 'p1', plannedPinned: true, plannedPinPos: 0 });
		expect(acts(b1, 'plan.move')).toHaveLength(1);
		expect(acts(b1, 'plan.move')[0].payload).toMatchObject({
			plate: plates1[0],
			printer: 'Garage',
			next: true
		});
	});

	it('"next" goes in front of the pins already on that printer, "after" behind them; the anchor is stored', async () => {
		const ok = (b: Record<string, unknown>, id = b1) =>
			call(MOVE(ev('owner', id, { ...b, confirm: true })));
		expect((await ok({ plate: plates1[1], printerId: 'p1' })).status).toBe(200);
		expect(rowsOf(b1).find((r) => r.plateNumber === plates1[1])!.pinPos).toBe(-1);
		const after = { buildId: b1, unitKey: `${plates1[1]}:1` };
		expect((await ok({ plate: plates1[2], printerId: 'p1', after })).status).toBe(200);
		const r3 = rowsOf(b1).find((r) => r.plateNumber === plates1[2])!;
		expect(r3.pinPos).toBe(1);
		expect(JSON.parse(r3.pinAfter!)).toEqual({ b: b1, k: after.unitKey });
		expect(
			loadBuildView(getDb(), b1, 'owner')!.plates.find((p) => p.number === plates1[2])!
				.plannedPinAfter
		).toEqual(after);
		// positions are workspace wide: another build's "next" on the same printer goes in front of all of them
		expect((await ok({ plate: plates2[0], printerId: 'p1' }, b2)).status).toBe(200);
		expect(rowsOf(b2)[0].pinPos).toBe(-2);
		// the same move again changes nothing and writes no activity row
		const n = acts(b1, 'plan.move').length;
		expect((await ok({ plate: plates1[2], printerId: 'p1', after })).status).toBe(200);
		expect(acts(b1, 'plan.move')).toHaveLength(n);
		expect(acts(b1, 'plan.move').at(-1)!.payload).toMatchObject({ afterPlate: plates1[1] });
	});

	it("drops the plain-pin API's effect on a manual place only when it is called again, and unpin undoes a move", async () => {
		expect((await call(UNPIN(ev('viewer', b1, { plates: [plates1[0]] })))).status).toBe(403);
		expect((await call(UNPIN(ev('owner', b1, { plates: [] })))).status).toBe(400);
		expect((await call(UNPIN(ev('owner', b1, { plates: [9999] })))).status).toBe(400);
		expect((await call(UNPIN(ev('editor', b1, { plates: [plates1[0]] })))).status).toBe(200);
		// the plan decides again: nothing is saved for an unpinned plate
		expect(rowsOf(b1).some((r) => r.plateNumber === plates1[0])).toBe(false);
		expect(acts(b1, 'plan.unpin')).toHaveLength(1);
		// nothing left to unpin: no second row
		expect((await call(UNPIN(ev('editor', b1, { plates: [plates1[0]] })))).status).toBe(200);
		expect(acts(b1, 'plan.unpin')).toHaveLength(1);
	});

	it('refuses (400, move-refused) a printer that cannot print the plate, whatever confirm says', async () => {
		const db = getDb();
		savePrinterSchedule(db, 'org1', 'p2', { tz: 'UTC', windows: [], tpu: false });
		// a plate with a TPU part: the kit's tire plates
		const v = loadBuildView(db, b2, 'owner')!;
		const tpuPlate = v.plates.find((p) =>
			p.parts.some((s) =>
				v.parts.find((x) => x.slug === s && v.filaments.find((f) => f.key === x.role)?.tpu)
			)
		);
		expect(tpuPlate).toBeTruthy();
		if (!tpuPlate) return;
		const r = await call(
			MOVE(ev('owner', b2, { plate: tpuPlate.number, printerId: 'p2', confirm: true }))
		);
		expect(r.status).toBe(400);
		expect(r.body.code).toBe('move-refused');
		expect((r.body.issues as { code: string }[])[0].code).toBe('no-tpu');
	});
});

describe('POST /plan/swap', () => {
	const mkTarget = (printerId: string, after: unknown = null) => ({ printerId, after });

	it('checks access on both builds and the workspace', async () => {
		const body = {
			a: { plate: plates1[3], ...mkTarget('p2') },
			b: { plate: plates2[1], buildId: b2, ...mkTarget('p1') },
			confirm: true
		};
		expect((await call(SWAP(ev(null, b1, body)))).status).toBe(401);
		expect((await call(SWAP(ev('viewer', b1, body)))).status).toBe(403);
		expect((await call(SWAP(ev('out', b1, body)))).status).toBe(404);
		// the other build is in another workspace
		const cross = { ...body, b: { ...body.b, buildId: other } };
		expect((await call(SWAP(ev('owner', b1, cross)))).status).toBe(404);
		expect((await call(SWAP(ev('owner', b1, { a: body.a })))).status).toBe(400);
		expect(
			(await call(SWAP(ev('owner', b1, { a: body.a, b: { ...body.a, plate: body.a.plate } }))))
				.status
		).toBe(400);
		expect(rowsOf(b2).some((r) => r.plateNumber === plates2[1])).toBe(false);
	});

	it('swaps two plates of two builds in one step and writes a row on each', async () => {
		const body = {
			a: { plate: plates1[3], ...mkTarget('p2') },
			b: {
				plate: plates2[1],
				buildId: b2,
				...mkTarget('p1', { buildId: b1, unitKey: `${plates1[2]}:1` })
			},
			confirm: true
		};
		const r = await call(SWAP(ev('editor', b1, body)));
		expect(r.status).toBe(200);
		const a = rowsOf(b1).find((x) => x.plateNumber === plates1[3])!;
		const b = rowsOf(b2).find((x) => x.plateNumber === plates2[1])!;
		expect(a).toMatchObject({ printerId: 'p2', pinned: true });
		expect(b).toMatchObject({ printerId: 'p1', pinned: true });
		expect(JSON.parse(b.pinAfter!)).toEqual({ b: b1, k: `${plates1[2]}:1` });
		expect(acts(b1, 'plan.swap')[0].payload).toMatchObject({
			plate: plates1[3],
			printer: 'Bench',
			withPlate: plates2[1],
			withPrinter: 'Garage',
			withBuild: 'Two'
		});
		expect(acts(b2, 'plan.swap')[0].payload).toMatchObject({ plate: plates2[1], withBuild: 'One' });
	});

	it('changes nothing when one half is refused (confirm missing)', async () => {
		const before = [rowsOf(b1).length, rowsOf(b2).length];
		const r = await call(
			SWAP(
				ev('owner', b1, {
					a: { plate: plates1[4] ?? plates1[0], ...mkTarget('p1') },
					b: { plate: plates2[2] ?? plates2[0], buildId: b2, ...mkTarget('p2') }
				})
			)
		);
		expect([409, 400]).toContain(r.status);
		expect([rowsOf(b1).length, rowsOf(b2).length]).toEqual(before);
	});

	it('refuses a draft on either side before anything is written or published', async () => {
		const seen: string[] = [];
		const off = subscribeBuildEvents(b1, (e) => seen.push(e.type));
		const body = {
			a: { plate: plates1[3], ...mkTarget('p2') },
			b: { plate: 1, buildId: draft, ...mkTarget('p1') },
			confirm: true
		};
		const before = rowsOf(b1).length;
		const swaps = acts(b1, 'plan.swap').length;
		expect((await call(SWAP(ev('owner', b1, body)))).status).toBe(400);
		off();
		expect(seen).toEqual([]);
		expect(rowsOf(b1).length).toBe(before);
		expect(acts(b1, 'plan.swap')).toHaveLength(swaps);
	});

	it('clears the plan-units cache of the workspace', async () => {
		workspacePlanUnitsCached(getDb(), 'org1', 'owner', b1, Date.now());
		expect(planUnitsCacheSize()).toBeGreaterThan(0);
		const r = await call(
			MOVE(ev('owner', b1, { plate: plates1[0], printerId: 'p2', confirm: true }))
		);
		expect(r.status).toBe(200);
		expect(planUnitsCacheSize()).toBe(0);
	});
});

describe('plan/assign next to manual moves', () => {
	it('a plain pin through assign keeps a manual place where it is and drops it elsewhere; unpinning through assign removes the row', async () => {
		const n = plates2[2] ?? plates2[0];
		const put = (body: unknown) =>
			ASSIGN({
				request: new Request('http://x.test/api', {
					method: 'PUT',
					body: JSON.stringify(body),
					headers: { 'content-type': 'application/json' }
				}),
				locals: { user: { id: 'owner' } },
				params: { id: b2 },
				url: new URL('http://x.test/api')
			} as never);
		const mv = await call(
			MOVE(ev('owner', b2, { plate: n, printerId: 'p1', after: null, confirm: true }))
		);
		expect(mv.status).toBe(200);
		const pos = rowsOf(b2).find((r) => r.plateNumber === n)!.pinPos;
		expect(pos).not.toBeNull();
		expect((await put({ plates: [n], printerId: 'p1' })).status).toBe(200);
		// pinning where it already is keeps the manual place; a plain pin elsewhere drops it
		expect(rowsOf(b2).find((r) => r.plateNumber === n)).toMatchObject({
			printerId: 'p1',
			pinned: true,
			pinPos: pos
		});
		expect((await put({ plates: [n], printerId: 'p2' })).status).toBe(200);
		expect(rowsOf(b2).find((r) => r.plateNumber === n)).toMatchObject({
			printerId: 'p2',
			pinned: true,
			pinPos: null,
			pinAfter: null
		});
		expect((await put({ plates: [n], printerId: 'p1', pinned: false })).status).toBe(200);
		expect(rowsOf(b2).some((r) => r.plateNumber === n)).toBe(false);
	});
});
