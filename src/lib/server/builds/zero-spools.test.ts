import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { openDb, runMigrations, type Db } from '../db';
import { buildFilaments, member, organization, templates, user } from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { promoteDraft } from './actions';
import { createBuild } from './create';
import { createDesign } from '../designs/designs';
import { applyDesignToBuild, updateBuildDesign } from '../designs/mutate';
import { loadBuildView } from './view';
import { filamentStats } from '../../domain/accounting';

// New builds start with 0 spools per colour (maintainer, 2026-12-15): the screens then say how much is
// short until the maker enters what they own. The template's recommended count stays a suggestion.

let db: Db;
let templateId: string;
const orgId = 'org1';

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	db.insert(organization)
		.values({ id: orgId, name: 'Chapter', slug: 'chapter', createdAt: new Date() })
		.run();
	db.insert(user).values({ id: 'owner', name: 'Olive', email: 'o@example.test' }).run();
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

const mk = (kind: 'build' | 'draft' = 'build', designId: string | null = null) =>
	createBuild(db, { organizationId: orgId, templateId, designId, name: 'B', kind }, 'owner');
const view = (id: string) => loadBuildView(db, id, 'owner')!;

describe('starting spools', () => {
	it('a new build starts every colour at 0 and still exposes the recommended count', () => {
		const v = view(mk());
		expect(v.filaments.length).toBeGreaterThan(0);
		for (const f of v.filaments) {
			expect(f.spools).toBe(0);
			expect(f.recommendedSpools).toBeGreaterThan(0);
		}
	});

	it('a Studio draft starts at 0, and so does the build it is promoted to', () => {
		const id = mk('draft');
		expect(view(id).filaments.every((f) => f.spools === 0)).toBe(true);
		promoteDraft(db, id, 'owner');
		expect(view(id).filaments.every((f) => f.spools === 0)).toBe(true);
	});

	it('a build from a saved design starts at 0, design-only colours too', () => {
		const src = mk();
		updateBuildDesign(db, src, 'owner', {
			addRole: { key: 'red', name: 'Red', material: 'PETG', hex: '#aa0000' }
		});
		const d = createDesign(db, 'owner', { buildId: src, name: 'D', isPublic: true });
		const v = view(mk('build', d.id));
		expect(v.filaments.some((f) => f.key === 'red')).toBe(true);
		expect(v.filaments.every((f) => f.spools === 0)).toBe(true);
	});

	it('applying a design to an existing build keeps the spools entered; new slots start at 0', () => {
		const src = mk();
		updateBuildDesign(db, src, 'owner', {
			addRole: { key: 'red', name: 'Red', material: 'PETG', hex: '#aa0000' }
		});
		const d = createDesign(db, 'owner', { buildId: src, name: 'D', isPublic: true });
		const target = mk();
		db.update(buildFilaments)
			.set({ spools: 3 })
			.where(and(eq(buildFilaments.buildId, target), eq(buildFilaments.roleKey, 'primary')))
			.run();
		applyDesignToBuild(db, d.id, target, 'owner');
		const v = view(target);
		expect(v.filaments.find((f) => f.key === 'primary')!.spools).toBe(3);
		expect(v.filaments.find((f) => f.key === 'red')!.spools).toBe(0);
	});

	it('a fresh build is short by the full need, never a negative spare', () => {
		const v = view(mk());
		for (const s of filamentStats(v).filter((x) => x.need > 0)) {
			expect(s.haveGrams).toBe(0);
			expect(s.short).toBe(true);
			expect(s.shortByGrams).toBeCloseTo(s.need);
		}
	});
});
