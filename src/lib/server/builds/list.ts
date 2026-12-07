import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { BuildKind } from '#lib/domain/types.ts';
import { isFinishedBuild } from '#lib/domain/finished.ts';
import { inactiveSlugs } from '#lib/domain/variants.ts';
import type { Db } from '../db';
import { activity, buildFilaments, buildParts, builds, templates } from '../db/schema';

export interface BuildRow {
	id: string;
	organizationId: string;
	name: string;
	phase: string;
	deliveryDate: string | null;
	setupStep: number | null;
	total: number;
	printed: number;
	progress: number;
	/** Handed off and nothing left to print (`isFinishedBuild`). */
	finished: boolean;
	/** Creation time, ms. */
	created: number;
}

/**
 * Builds with printed/total counts that respect each build's variant choices. Studio drafts
 * (kind 'draft') are left out unless asked for: they are not builds and never count as progress.
 */
export function buildRows(db: Db, orgIds: string[], kind: BuildKind = 'build'): BuildRow[] {
	if (!orgIds.length) return [];
	const groupsByTemplate = new Map(
		db
			.select({ id: templates.id, groups: templates.variantGroups })
			.from(templates)
			.all()
			.map((t) => [t.id, t.groups])
	);
	return db
		.select({
			id: builds.id,
			organizationId: builds.organizationId,
			name: builds.name,
			phase: builds.phase,
			deliveryDate: builds.deliveryDate,
			setupStep: builds.setupStep,
			templateId: builds.templateId,
			createdAt: builds.createdAt,
			choices: builds.variantChoices
		})
		.from(builds)
		.where(and(inArray(builds.organizationId, orgIds), eq(builds.kind, kind)))
		.orderBy(sql`${builds.createdAt} desc`)
		.all()
		.map(({ templateId, choices, createdAt, ...b }) => {
			const off = inactiveSlugs(groupsByTemplate.get(templateId) ?? [], choices);
			const rows = db
				.select({
					slug: buildParts.partSlug,
					status: buildParts.status,
					skipped: buildParts.skipped
				})
				.from(buildParts)
				.where(eq(buildParts.buildId, b.id))
				.all()
				.filter((r) => !off.has(r.slug) && !r.skipped);
			const total = rows.length;
			const printed = rows.filter((r) => r.status === 'Printed').length;
			return {
				...b,
				created: createdAt.getTime(),
				total,
				printed,
				progress: total ? Math.round((printed / total) * 100) : 0,
				finished: isFinishedBuild({ phase: b.phase, printed, total })
			};
		});
}

/** `rows` ordered by last activity (else creation), newest first. */
function byRecent(db: Db, rows: BuildRow[]): BuildRow[] {
	if (rows.length <= 1) return rows;
	const last = new Map(
		db
			.select({ id: activity.buildId, at: sql<number>`max(${activity.at})` })
			.from(activity)
			.where(
				inArray(
					activity.buildId,
					rows.map((r) => r.id)
				)
			)
			.groupBy(activity.buildId)
			.orderBy(desc(sql`max(${activity.at})`))
			.all()
			.map((r) => [r.id, Number(r.at)])
	);
	// `rows` is newest-created first; a stable sort keeps that order for builds without activity.
	return [...rows].sort((a, b) => (last.get(b.id) ?? b.created) - (last.get(a.id) ?? a.created));
}

/**
 * The builds touched most recently (last activity, else creation) across the given workspaces.
 * `activeOnly` leaves finished builds out before the limit applies.
 */
export function recentBuilds(
	db: Db,
	orgIds: string[],
	limit = 6,
	opts: { activeOnly?: boolean } = {}
): BuildRow[] {
	const rows = buildRows(db, orgIds);
	return byRecent(db, opts.activeOnly ? rows.filter((r) => !r.finished) : rows).slice(0, limit);
}

/** The nav's Builds menu: recent unfinished builds, and whether the user has any build at all. */
export function menuBuilds(
	db: Db,
	orgIds: string[],
	limit = 6
): { recent: BuildRow[]; hasBuilds: boolean } {
	const rows = buildRows(db, orgIds);
	return {
		recent: byRecent(
			db,
			rows.filter((r) => !r.finished)
		).slice(0, limit),
		hasBuilds: rows.length > 0
	};
}

export interface DraftRow {
	id: string;
	organizationId: string;
	name: string;
	templateName: string;
	/** Hex colours of the draft's filament slots, in slot order. */
	colors: string[];
	/** Last change (activity, else creation), ms. */
	updated: number;
}

/** Studio drafts in the given workspaces, most recently changed first. */
export function draftRows(db: Db, orgIds: string[]): DraftRow[] {
	if (!orgIds.length) return [];
	const rows = db
		.select({
			id: builds.id,
			organizationId: builds.organizationId,
			name: builds.name,
			templateName: templates.name,
			createdAt: builds.createdAt,
			design: builds.design
		})
		.from(builds)
		.innerJoin(templates, eq(templates.id, builds.templateId))
		.where(and(inArray(builds.organizationId, orgIds), eq(builds.kind, 'draft')))
		.all();
	if (!rows.length) return [];
	const ids = rows.map((r) => r.id);
	const last = new Map(
		db
			.select({ id: activity.buildId, at: sql<number>`max(${activity.at})` })
			.from(activity)
			.where(inArray(activity.buildId, ids))
			.groupBy(activity.buildId)
			.all()
			.map((r) => [r.id, Number(r.at)])
	);
	const fils = db
		.select({
			buildId: buildFilaments.buildId,
			hex: buildFilaments.hex,
			key: buildFilaments.roleKey
		})
		.from(buildFilaments)
		.where(inArray(buildFilaments.buildId, ids))
		.orderBy(sql`${buildFilaments}.rowid`)
		.all();
	return rows
		.map((r) => ({
			id: r.id,
			organizationId: r.organizationId,
			name: r.name,
			templateName: r.templateName,
			colors: fils.filter((f) => f.buildId === r.id).map((f) => f.hex),
			updated: last.get(r.id) ?? r.createdAt.getTime()
		}))
		.sort((a, b) => b.updated - a.updated);
}
