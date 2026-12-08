import { eq } from 'drizzle-orm';
import { kitRunsBySlug } from '#lib/domain/copies-total.ts';
import type { Db } from '../db';
import { templatePlateLayouts, templatePlates } from '../db/schema';

/**
 * Per part: the kit's own largest number of prints of a plate that holds only that part (all layouts).
 * Feeds `copiesTotal` for the build view, the print template and the arranger plan.
 */
export function kitRunsOf(db: Db, templateId: string): Map<string, number> {
	const rows = db
		.select({
			runs: templatePlates.runs,
			perPartRuns: templatePlates.perPartRuns,
			parts: templatePlates.parts
		})
		.from(templatePlates)
		.where(eq(templatePlates.templateId, templateId))
		.all();
	for (const l of db
		.select({ plates: templatePlateLayouts.plates })
		.from(templatePlateLayouts)
		.where(eq(templatePlateLayouts.templateId, templateId))
		.all())
		rows.push(
			...l.plates.map((p) => ({ runs: p.runs, perPartRuns: !!p.perPartRuns, parts: p.parts }))
		);
	return kitRunsBySlug(rows);
}
