import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { ArrangedPlate } from '#lib/domain/arrange.ts';
import type { BuildPrinter, VariantGroup } from '#lib/domain/types.ts';
import { organization, user } from './auth.schema';

const id = () =>
	text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
	integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`);

// ---- Templates (printable kits). Data only: no vendor models, images or files.

export const templates = sqliteTable(
	'templates',
	{
		id: id(),
		slug: text('slug').notNull().unique(),
		name: text('name').notNull(),
		version: text('version').notNull(),
		description: text('description').notNull().default(''),
		sourceUrl: text('source_url'),
		globalSettings: text('global_settings').notNull().default(''),
		sections: text('sections', { mode: 'json' })
			.$type<string[]>()
			.notNull()
			.default(sql`'[]'`),
		variantGroups: text('variant_groups', { mode: 'json' })
			.$type<VariantGroup[]>()
			.notNull()
			.default(sql`'[]'`),
		/** Workspace that owns this copy (a fork made from the user's own files); null = global, shown to everyone. */
		ownerOrgId: text('owner_org_id').references(() => organization.id, { onDelete: 'cascade' }),
		/** The global template this fork was copied from. */
		baseTemplateId: text('base_template_id'),
		createdAt: createdAt()
	},
	(t) => [index('templates_owner_org_idx').on(t.ownerOrgId)]
);

const templateId = () =>
	text('template_id')
		.notNull()
		.references(() => templates.id, { onDelete: 'cascade' });

export const templateFilamentRoles = sqliteTable(
	'template_filament_roles',
	{
		templateId: templateId(),
		key: text('key').notNull(),
		name: text('name').notNull(),
		material: text('material').notNull(),
		hex: text('hex').notNull(),
		tpu: integer('tpu', { mode: 'boolean' }).notNull().default(false),
		recommendedSpools: integer('recommended_spools').notNull().default(1)
	},
	(t) => [primaryKey({ columns: [t.templateId, t.key] })]
);

export const templateParts = sqliteTable(
	'template_parts',
	{
		templateId: templateId(),
		slug: text('slug').notNull(),
		name: text('name').notNull(),
		section: text('section').notNull(),
		defaultRole: text('default_role').notNull(),
		bomGrams: real('bom_grams'),
		qty: integer('qty'),
		walls: integer('walls'),
		infill: text('infill').notNull().default(''),
		supports: text('supports').notNull().default(''),
		brim: text('brim'),
		sourceFile: text('source_file').notNull().default(''),
		notes: text('notes', { mode: 'json' })
			.$type<string[]>()
			.notNull()
			.default(sql`'[]'`),
		components: text('components', { mode: 'json' })
			.$type<{ name: string; file?: string; settings: string }[]>()
			.notNull()
			.default(sql`'[]'`),
		allowedMaterials: text('allowed_materials', { mode: 'json' })
			.$type<string[]>()
			.notNull()
			.default(sql`'[]'`),
		symmetryGroup: text('symmetry_group'),
		guideRefs: text('guide_refs', { mode: 'json' })
			.$type<{ page: number; text: string }[]>()
			.notNull()
			.default(sql`'[]'`),
		sort: integer('sort').notNull().default(0)
	},
	(t) => [primaryKey({ columns: [t.templateId, t.slug] })]
);

export const templatePlates = sqliteTable(
	'template_plates',
	{
		templateId: templateId(),
		number: integer('number').notNull(),
		name: text('name').notNull(),
		estSeconds: integer('est_seconds'),
		runs: integer('runs').notNull().default(1),
		runNote: text('run_note'),
		perPartRuns: integer('per_part_runs', { mode: 'boolean' }).notNull().default(false),
		parts: text('parts', { mode: 'json' })
			.$type<string[]>()
			.notNull()
			.default(sql`'[]'`)
	},
	(t) => [primaryKey({ columns: [t.templateId, t.number] })]
);

export const templateGuidePages = sqliteTable(
	'template_guide_pages',
	{
		templateId: templateId(),
		page: integer('page').notNull(),
		title: text('title').notNull(),
		sort: integer('sort').notNull().default(0),
		/** Rendered page image under the uploads dir (milestone 6); null until a site admin imports the guide. */
		imagePath: text('image_path')
	},
	(t) => [primaryKey({ columns: [t.templateId, t.page] })]
);

/** Assembly checklist steps for a kit (milestone 6). Seeded data; editable by site admins later. */
export const templateAssemblySteps = sqliteTable(
	'template_assembly_steps',
	{
		templateId: templateId(),
		key: text('key').notNull(),
		sort: integer('sort').notNull().default(0),
		title: text('title').notNull(),
		description: text('description').notNull().default(''),
		guidePage: integer('guide_page'),
		/** Part slugs used in this step (filtered by the build's variant choices). */
		parts: text('parts', { mode: 'json' })
			.$type<string[]>()
			.notNull()
			.default(sql`'[]'`),
		/** Kit hardware used: [{ name, qty? }] */
		hardware: text('hardware', { mode: 'json' })
			.$type<{ name: string; qty?: number }[]>()
			.notNull()
			.default(sql`'[]'`),
		/** Fit tests / checks to tick: [{ key, text }] */
		checks: text('checks', { mode: 'json' })
			.$type<{ key: string; text: string }[]>()
			.notNull()
			.default(sql`'[]'`),
		/** Only shown when a variant option is chosen: { group, option } */
		when: text('when', { mode: 'json' }).$type<{ group: string; option: string }>()
	},
	(t) => [primaryKey({ columns: [t.templateId, t.key] })]
);

export const templateHardware = sqliteTable(
	'template_hardware',
	{
		templateId: templateId(),
		name: text('name').notNull(),
		qty: integer('qty'),
		note: text('note')
	},
	(t) => [primaryKey({ columns: [t.templateId, t.name] })]
);

export const templatePartPlacements = sqliteTable(
	'template_part_placements',
	{
		templateId: templateId(),
		slug: text('slug').notNull(),
		/** Column-major 4x4 (three.js order), mm. */
		matrix: text('matrix', { mode: 'json' }).$type<number[]>().notNull(),
		/** Extra instances, each a column-major 4x4. */
		instances: text('instances', { mode: 'json' })
			.$type<number[][]>()
			.notNull()
			.default(sql`'[]'`),
		placed: integer('placed', { mode: 'boolean' }).notNull().default(false),
		updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
	},
	(t) => [primaryKey({ columns: [t.templateId, t.slug] })]
);

/** The assembled 3D model of a template, built per install from uploaded STEP files. The GLB lives in the data volume (see uploadsDir()); this row records it. */
export const templateModels = sqliteTable('template_models', {
	templateId: text('template_id')
		.primaryKey()
		.references(() => templates.id, { onDelete: 'cascade' }),
	glbPath: text('glb_path').notNull(),
	/** Changes on every re-import; part of the model URL for cache busting. */
	version: text('version').notNull(),
	size: integer('size').notNull().default(0),
	/** Part slugs present as nodes in the GLB. */
	slugs: text('slugs', { mode: 'json' })
		.$type<string[]>()
		.notNull()
		.default(sql`'[]'`),
	sourceNote: text('source_note').notNull().default(''),
	createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
	createdAt: createdAt()
});

/** Background conversions of an uploaded STEP zip into the template's GLB (milestone 4). */
export const templateModelJobs = sqliteTable(
	'template_model_jobs',
	{
		id: id(),
		templateId: templateId(),
		status: text('status').notNull().default('queued'), // queued | running | done | failed
		progress: integer('progress').notNull().default(0), // 0-100
		message: text('message').notNull().default(''),
		/** Uploaded file under the uploads dir; deleted after the job unless kept for debugging. */
		inputPath: text('input_path').notNull(),
		/** Per-file results: { file, slug | null, status, triangles?, ms?, error? }[] */
		report: text('report', { mode: 'json' })
			.$type<Record<string, unknown>[]>()
			.notNull()
			.default(sql`'[]'`),
		createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
		finishedAt: integer('finished_at', { mode: 'timestamp_ms' })
	},
	(t) => [index('template_model_jobs_template_idx').on(t.templateId, t.createdAt)]
);

/**
 * Built-in plate layouts per printer family (milestone 5), e.g. 'xpa' (Bambu
 * X1/P1/A1, 24 plates) and 'h2d' (Bambu H2D/H2S, 21 plates). Data only: plate
 * names, part slugs, runs and estimates; no slicer files. `template_plates`
 * stays the default layout for existing code.
 */
export const templatePlateLayouts = sqliteTable(
	'template_plate_layouts',
	{
		templateId: templateId(),
		key: text('key').notNull(),
		name: text('name').notNull(),
		printerNote: text('printer_note').notNull().default(''),
		isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
		plates: text('plates', { mode: 'json' })
			.$type<
				{
					number: number;
					name: string;
					estSeconds: number | null;
					runs: number;
					runNote?: string;
					perPartRuns?: boolean;
					parts: string[];
				}[]
			>()
			.notNull()
			.default(sql`'[]'`),
		sort: integer('sort').notNull().default(0)
	},
	(t) => [primaryKey({ columns: [t.templateId, t.key] })]
);

// ---- Color designs

export const colorDesigns = sqliteTable('color_designs', {
	id: id(),
	templateId: templateId(),
	slug: text('slug').notNull().unique(),
	name: text('name').notNull(),
	authorUserId: text('author_user_id').references(() => user.id, { onDelete: 'set null' }),
	roles: text('roles', { mode: 'json' })
		.$type<{ key: string; name: string; material: string; hex: string }[]>()
		.notNull()
		.default(sql`'[]'`),
	partRoles: text('part_roles', { mode: 'json' })
		.$type<Record<string, string>>()
		.notNull()
		.default(sql`'{}'`),
	isPublic: integer('is_public', { mode: 'boolean' }).notNull().default(false),
	createdAt: createdAt()
});

// ---- Builds

export const builds = sqliteTable(
	'builds',
	{
		id: id(),
		organizationId: text('organization_id')
			.notNull()
			.references(() => organization.id, { onDelete: 'cascade' }),
		templateId: text('template_id')
			.notNull()
			.references(() => templates.id),
		name: text('name').notNull(),
		recipient: text('recipient'),
		hospital: text('hospital'),
		phase: text('phase').notNull().default('design'),
		deliveryDate: text('delivery_date'),
		design: text('design', { mode: 'json' }).$type<Record<string, unknown>>(),
		/** group key → option key; null on builds from before variants (= template defaults). */
		variantChoices: text('variant_choices', { mode: 'json' }).$type<Record<string, string>>(),
		/** Plate layout source: a template_plate_layouts key, or 'upload' when plates came from the build's own 3MF. Null = template default. */
		plateLayout: text('plate_layout'),
		/** Printer the build is planned for (BuildPrinter json); null = not chosen. */
		printer: text('printer', { mode: 'json' }).$type<BuildPrinter>(),
		/** Setup wizard: the step (1-5) the build is on; null = setup finished (or never started, for older builds). */
		setupStep: integer('setup_step'),
		/** 'build' (tracked build) | 'draft' (Design studio sandbox: no tracking; hidden from build lists). */
		kind: text('kind').notNull().default('build'),
		createdBy: text('created_by')
			.notNull()
			.references(() => user.id),
		createdAt: createdAt()
	},
	(t) => [index('builds_org_idx').on(t.organizationId)]
);

const buildId = () =>
	text('build_id')
		.notNull()
		.references(() => builds.id, { onDelete: 'cascade' });

/** One "added a spool" entry on a build filament slot (kg, ms timestamp). */
export type SpoolAdd = {
	id: string;
	kg: number;
	at: number;
	userId: string | null;
	note?: string;
	/** Spoolman spool created for this add (issue #59, later work); absent on older entries. */
	spoolmanSpoolId?: number;
};

export const buildFilaments = sqliteTable(
	'build_filaments',
	{
		buildId: buildId(),
		roleKey: text('role_key').notNull(),
		name: text('name').notNull(),
		material: text('material').notNull(),
		hex: text('hex').notNull(),
		spools: real('spools').notNull().default(0),
		/** Spools added after the start (kg each); total stock = spools + sum of these. */
		spoolAdds: text('spool_adds', { mode: 'json' })
			.$type<SpoolAdd[]>()
			.notNull()
			.default(sql`'[]'`),
		spoolmanSpoolId: integer('spoolman_spool_id'),
		/** Spoolman filament this slot is linked to (null = none / not yet backfilled). */
		spoolmanFilamentId: integer('spoolman_filament_id'),
		/**
		 * When the slot was linked to Spoolman (ms). Runs dated or created before this are never
		 * deducted. Null = unknown (legacy spool links keep today's behaviour).
		 */
		spoolmanLinkedAt: integer('spoolman_linked_at', { mode: 'timestamp_ms' }),
		/** "Not on hand": the maker has none of this filament right now; the planner won't plan prints that need it. */
		notOnHand: integer('not_on_hand', { mode: 'boolean' }).notNull().default(false),
		/** Optional 'YYYY-MM-DD' (workspace's local date) when it is back; the planner reads it at local midnight. */
		backOn: text('back_on')
	},
	(t) => [primaryKey({ columns: [t.buildId, t.roleKey] })]
);

export const buildParts = sqliteTable(
	'build_parts',
	{
		buildId: buildId(),
		partSlug: text('part_slug').notNull(),
		status: text('status').notNull().default('To print'),
		startedAt: integer('started_at', { mode: 'timestamp_ms' }),
		printedOn: text('printed_on'),
		runEstSeconds: integer('run_est_seconds'),
		comps: text('comps', { mode: 'json' })
			.$type<Record<string, boolean>>()
			.notNull()
			.default(sql`'{}'`),
		assigneeUserId: text('assignee_user_id').references(() => user.id, { onDelete: 'set null' }),
		/** Grams the maker typed for the whole part (all copies). Null = none entered. */
		manualGrams: real('manual_grams'),
		/**
		 * Piece indexes (into PartDef.components) of this part that are on the printer right now.
		 * Null = not a piece-level print (whole part, or not printing).
		 */
		printingComps: text('printing_comps', { mode: 'json' }).$type<number[]>(),
		/**
		 * Maker marked this part 'Not printing' (issue 113): it leaves progress, filament and
		 * time totals; status and runs are kept so it can be restored.
		 */
		skipped: integer('skipped', { mode: 'boolean' }).notNull().default(false),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
	},
	(t) => [primaryKey({ columns: [t.buildId, t.partSlug] })]
);

/**
 * A custom piece added to one build from the maker's own .3mf. Its plates are `build_plates`
 * rows with `source = 'custom:<id>'`, its parts are `build_parts` rows with the slugs in
 * `parts`; never part of a template.
 */
export const buildCustomPieces = sqliteTable(
	'build_custom_pieces',
	{
		id: id(),
		buildId: buildId(),
		name: text('name').notNull(),
		fileName: text('file_name'),
		sliced: integer('sliced', { mode: 'boolean' }).notNull().default(false),
		/** Kit part slugs this piece replaces. */
		replaces: text('replaces', { mode: 'json' })
			.$type<string[]>()
			.notNull()
			.default(sql`'[]'`),
		parts: text('parts', { mode: 'json' })
			.$type<{ slug: string; name: string; role: string }[]>()
			.notNull()
			.default(sql`'[]'`),
		/** Workspace library entry (no foreign key; a later migration adds that table). */
		libraryId: text('library_id'),
		createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
		createdAt: createdAt()
	},
	(t) => [index('build_custom_pieces_build_idx').on(t.buildId)]
);

/** Per-plate summary of a library piece (no geometry, never the 3MF). */
export type LibraryPlate = {
	name: string;
	estSeconds: number | null;
	grams: number | null;
	filamentGrams: Record<string, number>;
	role: string;
	runs: number;
	thumb: boolean;
};

/**
 * A custom part saved to a workspace (team or personal) from a build's custom piece so new
 * builds can include it. Holds per-plate summaries only, never the 3MF;
 * `build_custom_pieces.library_id` points here without a foreign key.
 */
export const workspaceCustomPieces = sqliteTable(
	'workspace_custom_pieces',
	{
		id: id(),
		organizationId: text('organization_id')
			.notNull()
			.references(() => organization.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		fileName: text('file_name'),
		sliced: integer('sliced', { mode: 'boolean' }).notNull().default(false),
		/** The kit the `replaces` slugs refer to (no foreign key). */
		templateId: text('template_id'),
		replaces: text('replaces', { mode: 'json' })
			.$type<string[]>()
			.notNull()
			.default(sql`'[]'`),
		plates: text('plates', { mode: 'json' })
			.$type<LibraryPlate[]>()
			.notNull()
			.default(sql`'[]'`),
		/** Included in new builds by default. */
		isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
		createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
		createdAt: createdAt()
	},
	(t) => [index('workspace_custom_pieces_org_idx').on(t.organizationId)]
);

export const buildPlates = sqliteTable(
	'build_plates',
	{
		buildId: buildId(),
		number: integer('number').notNull(),
		name: text('name').notNull(),
		estSeconds: integer('est_seconds'),
		runs: integer('runs').notNull().default(1),
		perPartRuns: integer('per_part_runs', { mode: 'boolean' }).notNull().default(false),
		parts: text('parts', { mode: 'json' })
			.$type<string[]>()
			.notNull()
			.default(sql`'[]'`),
		/**
		 * Part slug -> the component indexes of that part printed on this plate (same indexes as
		 * `print_runs.comps` / `printing_comps`). A slug that is absent means "the whole part"
		 * (the behaviour before this column). Empty object = nothing recorded.
		 */
		partPieces: text('part_pieces', { mode: 'json' })
			.$type<Record<string, number[]>>()
			.notNull()
			.default(sql`'{}'`),
		slicerGrams: real('slicer_grams'),
		/** Where slicerGrams / slicerByPart came from: 'user' (typed), 'file' (sliced 3MF), 'printer'. Null = older row; the reader infers it. */
		slicerGramsSource: text('slicer_grams_source').$type<'user' | 'file' | 'printer'>(),
		/** Time typed in by hand (seconds per run); overrides the file's and every estimated time. */
		manualEstSeconds: integer('manual_est_seconds'),
		/** Who set the manual time: 'user' (typed) or 'printer' (from a linked printer job; a typed one is never overwritten by it). */
		manualEstSource: text('manual_est_source').$type<'user' | 'printer'>(),
		slicerByPart: text('slicer_by_part', { mode: 'json' })
			.$type<Record<string, number>>()
			.notNull()
			.default(sql`'{}'`),
		thumbnailPath: text('thumbnail_path'),
		/** Grams per run by build filament role key, from a sliced 3MF (milestone 5). */
		filamentGrams: text('filament_grams', { mode: 'json' })
			.$type<Record<string, number>>()
			.notNull()
			.default(sql`'{}'`),
		/** Arranged plates (source 'arranged'): item positions in mm, see domain/arrange.ts ArrangedPlate. Null otherwise. */
		arrangement: text('arrangement', { mode: 'json' }).$type<ArrangedPlate>(),
		/** 'template' | 'layout:<key>' | 'upload:<build_uploads.id>' */
		source: text('source').notNull().default('template')
	},
	(t) => [primaryKey({ columns: [t.buildId, t.number] })]
);

export const printRuns = sqliteTable(
	'print_runs',
	{
		id: id(),
		buildId: buildId(),
		plateNumber: integer('plate_number'),
		partSlug: text('part_slug'),
		partSlugs: text('part_slugs', { mode: 'json' }).$type<string[]>(),
		/** Piece indexes the run covered; only meaningful with part_slug set. Null = whole part / plate run. */
		comps: text('comps', { mode: 'json' }).$type<number[]>(),
		date: text('date').notNull(),
		result: text('result').notNull(),
		grams: real('grams'),
		hours: real('hours'),
		/** The run's own planned time (seconds) when it was logged, from the parts' run time; pace compares against it. */
		estSeconds: integer('est_seconds'),
		printer: text('printer'),
		userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
		note: text('note').notNull().default(''),
		/**
		 * Exact creation time (set on insert by the app). Nullable only because SQLite cannot add a
		 * column with an expression default; migration 0003 back-fills every existing row.
		 */
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date())
	},
	(t) => [index('print_runs_build_idx').on(t.buildId)]
);

export const activity = sqliteTable(
	'activity',
	{
		id: id(),
		buildId: buildId(),
		userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
		kind: text('kind').notNull(),
		payload: text('payload', { mode: 'json' })
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'`),
		at: integer('at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
	},
	(t) => [index('activity_build_idx').on(t.buildId, t.at)]
);

/** Slicer files uploaded to a build (milestone 5). The original file is not kept; only the parsed summary and thumbnails. */
export const buildUploads = sqliteTable(
	'build_uploads',
	{
		id: id(),
		buildId: buildId(),
		kind: text('kind').notNull().default('3mf'),
		fileName: text('file_name').notNull(),
		size: integer('size').notNull().default(0),
		/** Parsed, normalised 3MF summary (printer, filaments, plates, objects) plus the user's object → part mapping. */
		summary: text('summary', { mode: 'json' })
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'`),
		status: text('status').notNull().default('parsed'), // parsed | applied | discarded
		createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
		createdAt: createdAt()
	},
	(t) => [index('build_uploads_build_idx').on(t.buildId, t.createdAt)]
);

/**
 * Print-orientation geometry of a template's parts, imported by a site admin from the
 * kit author's profile 3MF (numbers in `footprint`/`hull`/`settings`, the mesh in a
 * binary file under uploadsDir()/print/<templateId>/<slug>.bin, never in git).
 * One row per part slug; duplicate objects (16 tires, 8 wheel pins) are one mesh plus
 * `footprint.copies`. Format: src/lib/server/print-geometry/README in `format.ts`.
 */
export const templatePrintGeometry = sqliteTable(
	'template_print_geometry',
	{
		templateId: templateId(),
		slug: text('slug').notNull(),
		/** PrintFootprint json: width/depth/height in mm plus copies per run. */
		footprint: text('footprint', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
		/** 2D convex hull of the footprint, [x, y][] in mm, centred on the footprint's bbox centre. */
		hull: text('hull', { mode: 'json' }).$type<[number, number][]>().notNull(),
		height: real('height').notNull(),
		tris: integer('tris').notNull().default(0),
		/** MakeGood's per-object slicer settings (wall_loops, sparse_infill_density, support, brim, layer height). */
		settings: text('settings', { mode: 'json' })
			.$type<Record<string, string>>()
			.notNull()
			.default(sql`'{}'`),
		/** Relative to uploadsDir(): `print/<templateId>/<slug>.bin`. */
		meshPath: text('mesh_path').notNull(),
		sourceNote: text('source_note').notNull().default(''),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
	},
	(t) => [primaryKey({ columns: [t.templateId, t.slug] })]
);

// ---- Assembly and handoff (milestone 6)

/** Per-build progress on assembly steps, their checks and hardware ticks. */
export const buildAssembly = sqliteTable(
	'build_assembly',
	{
		buildId: buildId(),
		/** template_assembly_steps.key, or '<stepKey>:check:<checkKey>' / '<stepKey>:hw:<name>' */
		itemKey: text('item_key').notNull(),
		done: integer('done', { mode: 'boolean' }).notNull().default(false),
		note: text('note').notNull().default(''),
		doneBy: text('done_by').references(() => user.id, { onDelete: 'set null' }),
		doneAt: integer('done_at', { mode: 'timestamp_ms' })
	},
	(t) => [primaryKey({ columns: [t.buildId, t.itemKey] })]
);

/** Photos attached to a build (progress, finished chair, handoff). Files live under the uploads dir. */
export const buildPhotos = sqliteTable(
	'build_photos',
	{
		id: id(),
		buildId: buildId(),
		kind: text('kind').notNull().default('progress'), // progress | finished | handoff
		path: text('path').notNull(),
		thumbPath: text('thumb_path'),
		caption: text('caption').notNull().default(''),
		width: integer('width'),
		height: integer('height'),
		createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
		createdAt: createdAt()
	},
	(t) => [index('build_photos_build_idx').on(t.buildId, t.createdAt)]
);

/** Handoff record for a finished chair: one row per build. */
export const buildHandoff = sqliteTable('build_handoff', {
	buildId: text('build_id')
		.primaryKey()
		.references(() => builds.id, { onDelete: 'cascade' }),
	recipientName: text('recipient_name'),
	organization: text('organization'), // hospital / clinic / family
	contact: text('contact'), // free text; never shown to viewers outside the team
	handedOffOn: text('handed_off_on'), // YYYY-MM-DD
	location: text('location'),
	notes: text('notes').notNull().default(''),
	safetyChecked: integer('safety_checked', { mode: 'boolean' }).notNull().default(false),
	updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
});

// ---- Printers and Spoolman (milestone 7)

/** A printer a team connects to (LAN). Secrets (access codes, API keys) are stored encrypted. */
export const printers = sqliteTable(
	'printers',
	{
		id: id(),
		organizationId: text('organization_id')
			.notNull()
			.references(() => organization.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		/** elegoo-sdcp | moonraker | octoprint | bambu-lan */
		kind: text('kind').notNull(),
		host: text('host').notNull(),
		port: integer('port'),
		/** printer catalog id (src/lib/printers/catalog.ts) */
		catalogId: text('catalog_id'),
		/** AES-GCM encrypted JSON of secrets (API key, access code, serial); never sent to the browser. */
		secretEnc: text('secret_enc'),
		enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
		/** Camera override (http/https, same host as the printer); null = automatic default per printer type. */
		cameraUrl: text('camera_url'),
		cameraEnabled: integer('camera_enabled', { mode: 'boolean' }).notNull().default(true),
		lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }),
		/** Last normalised status snapshot (state, progress, file, temps, remaining). */
		lastStatus: text('last_status', { mode: 'json' }).$type<Record<string, unknown>>(),
		createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
		createdAt: createdAt()
	},
	(t) => [index('printers_org_idx').on(t.organizationId)]
);

/** A print job seen on a printer, optionally linked to a build plate; drives Now printing and auto-logged runs. */
export const printerJobs = sqliteTable(
	'printer_jobs',
	{
		id: id(),
		printerId: text('printer_id')
			.notNull()
			.references(() => printers.id, { onDelete: 'cascade' }),
		buildId: text('build_id').references(() => builds.id, { onDelete: 'set null' }),
		plateNumber: integer('plate_number'),
		partSlugs: text('part_slugs', { mode: 'json' }).$type<string[]>(),
		/** Pieces of the job's single part (part_slugs has one slug) the job covers. Null = whole part(s). */
		comps: text('comps', { mode: 'json' }).$type<number[]>(),
		fileName: text('file_name').notNull().default(''),
		status: text('status').notNull().default('printing'), // printing | paused | done | failed | cancelled
		progress: real('progress'),
		startedAt: integer('started_at', { mode: 'timestamp_ms' }),
		finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
		/** print_runs.id once the finished job has been logged (auto or confirmed). */
		runId: text('run_id'),
		createdAt: createdAt()
	},
	(t) => [index('printer_jobs_printer_idx').on(t.printerId, t.startedAt)]
);

/** Team-level integration settings (Spoolman URL etc.). */
export const organizationSettings = sqliteTable('organization_settings', {
	organizationId: text('organization_id')
		.primaryKey()
		.references(() => organization.id, { onDelete: 'cascade' }),
	spoolmanUrl: text('spoolman_url'),
	/** Deduct logged grams from linked Spoolman spools automatically. */
	spoolmanAutoDeduct: integer('spoolman_auto_deduct', { mode: 'boolean' }).notNull().default(false),
	settings: text('settings', { mode: 'json' })
		.$type<Record<string, unknown>>()
		.notNull()
		.default(sql`'{}'`),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
});

/** Last-seen Spoolman filament per workspace, so pickers and stock lines work offline. */
export const spoolmanCache = sqliteTable(
	'spoolman_cache',
	{
		organizationId: text('organization_id')
			.notNull()
			.references(() => organization.id, { onDelete: 'cascade' }),
		/** The filament's id in that workspace's Spoolman. */
		spoolmanFilamentId: integer('spoolman_filament_id').notNull(),
		/** The Spoolman filament record as fetched (opaque JSON). */
		data: text('data', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
		fetchedAt: integer('fetched_at', { mode: 'timestamp_ms' }).notNull(),
		/** Last fetch error (null = last fetch succeeded); data is then stale. */
		error: text('error')
	},
	(t) => [primaryKey({ columns: [t.organizationId, t.spoolmanFilamentId] })]
);

/** A team's own filaments (brand, type, color), reusable across its builds and shown first in pickers. */
export const customFilaments = sqliteTable(
	'custom_filaments',
	{
		id: id(),
		organizationId: text('organization_id')
			.notNull()
			.references(() => organization.id, { onDelete: 'cascade' }),
		brand: text('brand').notNull(),
		/** Material/type as makers write it: PETG, PETG HF, TPU 95A, PLA+… (drives slot compatibility). */
		material: text('material').notNull(),
		colorName: text('color_name').notNull(),
		hex: text('hex').notNull(),
		/** Optional: finish (matte | silk | glossy | translucent …), hardness (e.g. 95A), product URL, notes. */
		finish: text('finish'),
		hardness: text('hardness'),
		url: text('url'),
		notes: text('notes').notNull().default(''),
		createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
	},
	(t) => [index('custom_filaments_org_idx').on(t.organizationId)]
);

/**
 * What a build has learned about each part from a sliced file (or the printer): real print time and
 * grams, used by arranging and totals instead of estimates. Independent of the build's plate layout.
 */
export const buildPartProfiles = sqliteTable(
	'build_part_profiles',
	{
		buildId: buildId(),
		partSlug: text('part_slug').notNull(),
		/** Seconds to print one copy of this part (all its pieces), as sliced. */
		secondsPerCopy: real('seconds_per_copy'),
		/** Grams per copy by filament role key, as sliced. */
		gramsByRole: text('grams_by_role', { mode: 'json' })
			.$type<Record<string, number>>()
			.notNull()
			.default(sql`'{}'`),
		/** 'upload:<build_uploads.id>' | 'printer' | 'manual' */
		source: text('source').notNull(),
		/** 'exact' (per-object data) | 'volume-split' (plate total shared by mesh volume) */
		method: text('method').notNull().default('volume-split'),
		/** Snapshot of the filament role and printer the slice was made for (to flag stale data). */
		context: text('context', { mode: 'json' })
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'`),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
	},
	(t) => [primaryKey({ columns: [t.buildId, t.partSlug] })]
);

// ---- Site admins assigned in-app (in addition to any configured by env). Additive; the
// access rule lives in access.ts.

export const siteAdmin = sqliteTable('site_admin', {
	userId: text('user_id')
		.primaryKey()
		.references(() => user.id, { onDelete: 'cascade' }),
	grantedBy: text('granted_by').references(() => user.id, { onDelete: 'set null' }),
	grantedAt: integer('granted_at', { mode: 'timestamp_ms' })
		.notNull()
		.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
});

// ---- Print planner (additive). Rows are keyed by a plate signature (src/lib/domain/plate-sig.ts)
// so a re-arrange that yields the same plate keeps its plan; unmatched rows are ignored and pruned.

/** Phase 1: the printer a plate is planned for (a label, not a command). */
export const buildPlatePlans = sqliteTable(
	'build_plate_plans',
	{
		buildId: buildId(),
		plateSig: text('plate_sig').notNull(),
		/** Hint / tie-break for plates with identical signatures. */
		plateNumber: integer('plate_number').notNull(),
		printerId: text('printer_id')
			.notNull()
			.references(() => printers.id, { onDelete: 'cascade' }),
		/** Phase 3: the planner may not move it. */
		pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
		/**
		 * Manual move: order among the plates pinned by hand on this printer (workspace-wide; smaller prints
		 * first; negative is fine). Null = a plain pin (printer only) or no pin. See the header of
		 * `src/lib/domain/planner.ts`, "Manual moves".
		 */
		pinPos: integer('pin_pos'),
		/**
		 * Manual move: the unit this plate prints after, as JSON `{"b": buildId, "k": unitKey}`; null = next.
		 * Not a foreign key: the unit may be done or gone, which just means "next".
		 */
		pinAfter: text('pin_after'),
		updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
	},
	(t) => [primaryKey({ columns: [t.buildId, t.plateSig, t.plateNumber] })]
);

/** Phase 2: per-printer time and grams of a plate, per run. */
export const buildPlatePrinterFigures = sqliteTable(
	'build_plate_printer_figures',
	{
		buildId: buildId(),
		printerId: text('printer_id')
			.notNull()
			.references(() => printers.id, { onDelete: 'cascade' }),
		plateSig: text('plate_sig').notNull(),
		plateNumber: integer('plate_number').notNull(),
		/** Seconds per run (1 s..30 days, the fileSeconds rule). */
		estSeconds: integer('est_seconds'),
		/** Grams per run (the fileGrams rule). */
		grams: real('grams'),
		/** Grams per run by role key. */
		filamentGrams: text('filament_grams', { mode: 'json' })
			.$type<Record<string, number>>()
			.notNull()
			.default(sql`'{}'`),
		/** 'upload:<build_uploads.id>' | 'user' */
		source: text('source').notNull(),
		fileName: text('file_name'),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
	},
	(t) => [primaryKey({ columns: [t.buildId, t.printerId, t.plateSig, t.plateNumber] })]
);
