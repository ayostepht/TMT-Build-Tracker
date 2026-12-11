/** Job-to-plate linking tie-break: a plate planned for this printer wins among file-name matches. */
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDb, runMigrations, type Db } from '../db';
import { member, organization, printers, templates, user } from '../db/schema';
import { createBuild } from '../builds/create';
import { assignPlanned } from '../builds/actions';
import { loadBuildView } from '../builds/view';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { createPrinter } from './store';
import { findPlateForFile } from './jobs';

let db: Db;
let a: string;
let b: string;
let p1: string;
let p2: string;

const row = (id: string) => db.select().from(printers).where(eq(printers.id, id)).get()!;
const firstPlate = (id: string) => loadBuildView(db, id, 'owner')!.plates[0];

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
	const mk = (name: string) =>
		createBuild(db, { organizationId: 'org1', templateId, designId: null, name }, 'owner');
	a = mk('Alpha');
	b = mk('Bravo');
	const mkPrinter = (name: string, host: string) =>
		createPrinter(db, 'org1', 'owner', { name, kind: 'elegoo-sdcp', host }).id;
	p1 = mkPrinter('Shop One', '10.0.0.1');
	p2 = mkPrinter('Shop Two', '10.0.0.2');
});

describe('findPlateForFile planned-printer tie-break', () => {
	it('prefers the build whose plate is planned for this printer', () => {
		const n = firstPlate(a).number;
		expect(firstPlate(b).number).toBe(n);
		const file = `Plate ${n}.gcode`;
		// Same name match in both builds: ambiguous, never guessed.
		expect(findPlateForFile(db, row(p1), file)).toBeNull();
		assignPlanned(db, b, 'owner', { plates: [n], printerId: p1 });
		const hit = findPlateForFile(db, row(p1), file);
		expect(hit?.view.build.id).toBe(b);
		expect(hit?.plate).toBe(n);
		// Planned for another printer: no help for this one.
		expect(findPlateForFile(db, row(p2), file)).toBeNull();
	});

	it('does not break the tie when both are planned for this printer', () => {
		const n = firstPlate(a).number;
		assignPlanned(db, a, 'owner', { plates: [n], printerId: p1 });
		assignPlanned(db, b, 'owner', { plates: [n], printerId: p1 });
		expect(findPlateForFile(db, row(p1), `Plate ${n}.gcode`)).toBeNull();
	});

	it('never links without a file-name match, plan or not', () => {
		const n = firstPlate(a).number;
		assignPlanned(db, a, 'owner', { plates: [n], printerId: p1 });
		expect(findPlateForFile(db, row(p1), 'mystery.gcode')).toBeNull();
	});
});
