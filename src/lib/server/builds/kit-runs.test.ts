import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDb, runMigrations, type Db } from '../db';
import { templatePlateLayouts, templatePlates, templates } from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { kitRunsOf } from './kit-runs';

process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), 'tmt-kit-runs-')), 'unused.db');

let db: Db;
let templateId: string;

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	db.delete(templatePlates).where(eq(templatePlates.templateId, templateId)).run();
	db.delete(templatePlateLayouts).where(eq(templatePlateLayouts.templateId, templateId)).run();
});

const plate = (number: number, runs: number, parts: string[], perPartRuns = false) =>
	db
		.insert(templatePlates)
		.values({ templateId, number, name: `P${number}`, runs, parts, perPartRuns })
		.run();

describe('kitRunsOf', () => {
	it('takes the runs of a plate that holds only that part', () => {
		plate(1, 2, ['tires']);
		expect(kitRunsOf(db, templateId).get('tires')).toBe(2);
	});

	it('ignores mixed plates, per-part-run plates and parts on no plate', () => {
		plate(1, 4, ['tires', 'frame']);
		plate(2, 5, ['seat'], true);
		const m = kitRunsOf(db, templateId);
		expect(m.has('tires')).toBe(false);
		expect(m.has('frame')).toBe(false);
		expect(m.has('seat')).toBe(false);
		expect(m.get('wheel')).toBeUndefined();
	});

	it('takes the largest across plates and layouts', () => {
		plate(1, 2, ['tires']);
		db.insert(templatePlateLayouts)
			.values({
				templateId,
				key: 'alt',
				name: 'Alt',
				plates: [{ number: 1, name: 'A', estSeconds: null, runs: 3, parts: ['tires'] }]
			})
			.run();
		expect(kitRunsOf(db, templateId).get('tires')).toBe(3);
	});
});
