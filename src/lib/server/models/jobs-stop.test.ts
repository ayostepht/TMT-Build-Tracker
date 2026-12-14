import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDb, runMigrations, type Db } from '../db';
import { templateModelJobs, templateModels, templates } from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import {
	createJob,
	failStaleModelJobs,
	getJob,
	kickQueue,
	resetModelQueueStopForTests,
	runQueue,
	setConverter,
	stopModelQueue,
	type Converter
} from './jobs';
import type { ConvertResult } from './convert';

let db: Db;
let tid: string;
let dir: string;

const result: ConvertResult = {
	version: 'abc123',
	size: 1,
	slugs: ['seat-center'],
	triangles: 1,
	ms: 1,
	report: [{ file: 'a.step', slug: 'seat-center', status: 'ok' }]
};
const zip = (name: string) => {
	const p = join(dir, name);
	writeFileSync(p, 'PK');
	return p;
};
const add = (templateId: string, name: string) =>
	createJob(db, { templateId, inputPath: zip(name), userId: null, fileName: name });

/** A converter that stays pending until the test settles it or the stop signal fires. */
function hanging() {
	const h = {
		started: Promise.withResolvers<void>(),
		killed: false,
		calls: 0,
		resolve: undefined as unknown as (r: ConvertResult) => void,
		reject: undefined as unknown as (e: Error) => void
	};
	const fn: Converter = (_zip, _t, onProgress, signal) => {
		h.calls++;
		h.started.resolve();
		onProgress(40, 'Converting');
		return new Promise<ConvertResult>((res, rej) => {
			h.resolve = res;
			h.reject = rej;
			signal?.addEventListener('abort', () => {
				h.killed = true;
				rej(new Error('killed'));
			});
		});
	};
	return { h, fn };
}

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	tid = db.select().from(templates).get()!.id;
	dir = mkdtempSync(join(tmpdir(), 'tmt-jobs-stop-'));
	resetModelQueueStopForTests();
});
afterEach(() => {
	setConverter(null);
	resetModelQueueStopForTests();
	vi.restoreAllMocks();
});

describe('stopModelQueue', () => {
	it('kills the running conversion and leaves the job as the next start would', async () => {
		const { h, fn } = hanging();
		setConverter(fn);
		const job = add(tid, 'a.zip');
		const drain = runQueue(db);
		await h.started.promise;
		expect(getJob(db, tid, job.id)!.status).toBe('running');

		stopModelQueue(db);
		expect(h.killed).toBe(true);
		const j = getJob(db, tid, job.id)!;
		expect(j.status).toBe('failed');
		expect(j.message).toBe('Interrupted by a server restart');
		expect(j.finishedAt).toBeTruthy();
		expect(existsSync(job.inputPath)).toBe(false);

		await drain;
		expect(getJob(db, tid, job.id)!.message).toBe('Interrupted by a server restart');
		// Nothing left for the next start to repair.
		expect(failStaleModelJobs(db)).toBe(0);
	});

	it('takes no further job and leaves queued ones queued', async () => {
		const { h, fn } = hanging();
		setConverter(fn);
		const other = db
			.insert(templates)
			.values({ ...db.select().from(templates).get()!, id: 'other-kit', slug: 'other-kit' })
			.returning()
			.get();
		const a = add(tid, 'a.zip');
		const b = add(other.id, 'b.zip');
		// Same-second inserts tie on createdAt: make `a` the oldest so the order is fixed.
		db.update(templateModelJobs)
			.set({ createdAt: new Date(Date.now() - 60_000) })
			.where(eq(templateModelJobs.id, a.id))
			.run();
		const drain = runQueue(db);
		await h.started.promise;
		stopModelQueue(db);
		await drain;
		expect(h.calls).toBe(1);
		expect(getJob(db, other.id, b.id)!.status).toBe('queued');
		expect(existsSync(b.inputPath)).toBe(true);
		expect(getJob(db, tid, a.id)!.status).toBe('failed');
		kickQueue(db);
		await Promise.resolve();
		expect(h.calls).toBe(1);
	});

	it('writes nothing when the converter settles after the database closed', async () => {
		const { h, fn } = hanging();
		setConverter(fn);
		const job = add(tid, 'a.zip');
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		const drain = runQueue(db);
		await h.started.promise;
		stopModelQueue(db);
		const before = getJob(db, tid, job.id)!;
		// The late resolve (a result that raced the kill) and the late reject must both be ignored.
		h.resolve(result);
		h.reject(new Error('late'));
		await expect(drain).resolves.toBeUndefined();
		expect(getJob(db, tid, job.id)).toEqual(before);
		expect(db.select().from(templateModels).all()).toHaveLength(0);
		expect(errors).not.toHaveBeenCalled();
	});

	it('does not touch the closed database', async () => {
		const { h, fn } = hanging();
		setConverter(fn);
		add(tid, 'a.zip');
		const drain = runQueue(db);
		await h.started.promise;
		stopModelQueue(db);
		const spy = vi.spyOn(db, 'update');
		h.resolve(result);
		await drain;
		expect(spy).not.toHaveBeenCalled();
	});

	it('is a no-op without a running job, and idempotent', () => {
		expect(() => stopModelQueue(db)).not.toThrow();
		expect(() => stopModelQueue(db)).not.toThrow();
		const queued = add(tid, 'q.zip');
		expect(getJob(db, tid, queued.id)!.status).toBe('queued');
	});

	it('does not overwrite a job that already finished', async () => {
		setConverter(async () => result);
		const job = add(tid, 'd.zip');
		await runQueue(db);
		stopModelQueue(db);
		expect(getJob(db, tid, job.id)!.status).toBe('done');
		expect(
			db.select().from(templateModelJobs).where(eq(templateModelJobs.id, job.id)).get()!.status
		).toBe('done');
	});

	it('a late reject after the hook does not surface as an error', async () => {
		const { h, fn } = hanging();
		setConverter(fn);
		add(tid, 'a.zip');
		const drain = runQueue(db);
		await h.started.promise;
		stopModelQueue(db);
		h.reject(new Error('late'));
		await expect(drain).resolves.toBeUndefined();
	});
});
