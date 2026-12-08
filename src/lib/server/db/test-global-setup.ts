// Vitest globalSetup (runs once in the main process, before any worker starts): one temporary
// root per test run. Workers inherit TMPDIR/TMP/TEMP, so every `mkdtemp(join(tmpdir(), …))` in a
// test file, and app code that calls `tmpdir()`, lands inside it; it is removed when the run ends,
// also for a file whose afterAll never ran (all tests skipped, worker killed).
// Set TMT_TEST_KEEP_TMP=1 to keep everything: nothing is redirected and nothing is removed.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default function setup() {
	if (process.env.TMT_TEST_KEEP_TMP) return;

	const root = mkdtempSync(join(tmpdir(), 'tmt-test-run-'));
	// os.tmpdir() reads TMPDIR, then TMP, then TEMP on POSIX and TEMP, then TMP on Windows.
	process.env.TMPDIR = process.env.TMP = process.env.TEMP = root;

	let removed = false;
	const removeRoot = () => {
		if (removed) return;
		removed = true;
		try {
			rmSync(root, { recursive: true, force: true });
		} catch {
			// never fail a run over cleanup
		}
	};
	// Second line of defence for a run that ends without calling teardown (interrupted).
	process.once('exit', removeRoot);
	return removeRoot;
}
