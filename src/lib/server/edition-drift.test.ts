import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
	areaOf,
	classifyFile,
	compareTrees,
	diffLines,
	diffNormalized,
	equalNormalized,
	globMatch,
	intendedIndex,
	listFiles,
	main,
	myersMatches,
	normalizeTokens,
	parseArgs,
	renderText,
	tokenize,
	tokenizeFile,
	validateIntended,
	type IntendedEntry
} from '../../../scripts/edition-drift.mjs';

// scripts/edition-drift.mjs: the report that compares this edition with the hosted one.

/** A path that only exists on one machine (built from parts so this file holds none). */
const MACHINE_PATH = new RegExp(['', '(Users|private|tmp)', ''].join('/'));

/** Normalised token stream of a TypeScript snippet, as one string. */
function norm(code: string, path = 'a.ts'): string {
	return tokenizeFile(path, code, true)
		.map((t) => t.text)
		.join(' ');
}
const same = (a: string, b: string, path = 'a.ts') => equalNormalized(path, a, b);

describe('areaOf', () => {
	it('groups paths', () => {
		expect(areaOf('src/lib/domain/arrange.ts')).toBe('src/lib/domain');
		expect(areaOf('src/lib/components/design/Swatch.svelte')).toBe('src/lib/components');
		expect(areaOf('src/lib/client/api.ts')).toBe('src/lib/client');
		expect(areaOf('src/lib/server/access.ts')).toBe('src/lib/server (files)');
		expect(areaOf('src/lib/server/builds/actions.ts')).toBe('src/lib/server/builds');
		expect(areaOf('src/lib/server/builds/deep/x.ts')).toBe('src/lib/server/builds');
		expect(areaOf('src/routes/(site)/+page.svelte')).toBe('src/routes');
		expect(areaOf('e2e/a.spec.ts')).toBe('e2e');
		expect(areaOf('src/hooks.server.ts')).toBe('other src');
		expect(areaOf('src/lib/printers/status.ts')).toBe('other src');
		expect(areaOf('src/lib/team-wording.ts')).toBe('other src');
	});
});

describe('globMatch', () => {
	it('matches ** across directories and * within one', () => {
		expect(globMatch('src/**', 'src/a/b/c.ts')).toBe(true);
		expect(globMatch('src/*', 'src/a/b.ts')).toBe(false);
		expect(globMatch('src/*/b.ts', 'src/a/b.ts')).toBe(true);
		expect(globMatch('src/**/b.ts', 'src/b.ts')).toBe(true);
		expect(globMatch('src/**/b.ts', 'src/x/y/b.ts')).toBe(true);
		expect(globMatch('src/**/b.ts', 'src/x/yb.ts')).toBe(false);
		expect(globMatch('a?c', 'abc')).toBe(true);
		expect(globMatch('a?c', 'a/c')).toBe(false);
	});
	it('treats route-group parentheses, brackets and dots literally', () => {
		expect(globMatch('src/routes/(site)/**', 'src/routes/(site)/demo/+page.svelte')).toBe(true);
		expect(globMatch('src/routes/(site)/**', 'src/routes/site/demo/+page.svelte')).toBe(false);
		expect(globMatch('src/routes/api/[id]/**', 'src/routes/api/[id]/x/+server.ts')).toBe(true);
		expect(globMatch('src/routes/api/[id]/**', 'src/routes/api/i/x/+server.ts')).toBe(false);
		expect(globMatch('a.ts', 'axts')).toBe(false);
		expect(globMatch('a+b(c)', 'a+b(c)')).toBe(true);
	});
	it('supports {a,b} alternation and keeps other braces literal', () => {
		expect(globMatch('e2e/{a,b}.spec.ts', 'e2e/b.spec.ts')).toBe(true);
		expect(globMatch('e2e/{a,b}.spec.ts', 'e2e/c.spec.ts')).toBe(false);
		expect(globMatch('{src/x/**,e2e/y.ts}', 'src/x/deep/z.ts')).toBe(true);
		expect(globMatch('{src/x/**,e2e/y.ts}', 'e2e/y.ts')).toBe(true);
		expect(globMatch('a{b}c', 'a{b}c')).toBe(true);
	});
	it('anchors the whole path', () => {
		expect(globMatch('src/a.ts', 'x/src/a.ts')).toBe(false);
		expect(globMatch('src/a', 'src/a.ts')).toBe(false);
	});
});

describe('line diff', () => {
	it('counts added and removed lines', () => {
		expect(diffLines('a\nb\nc\n', 'a\nb\nc\n')).toEqual({ added: 0, removed: 0, approx: false });
		expect(diffLines('a\nb\nc\n', 'a\nX\nc\n')).toEqual({ added: 1, removed: 1, approx: false });
		expect(diffLines('a\nb\n', 'a\nb\nc\nd\n')).toEqual({ added: 2, removed: 0, approx: false });
		expect(diffLines('a\nb\nc\n', 'c\n')).toEqual({ added: 0, removed: 2, approx: false });
		expect(diffLines('', 'a\n')).toEqual({ added: 1, removed: 0, approx: false });
		// A moved line is one removal and one addition.
		expect(diffLines('a\nb\nc\nd\n', 'b\nc\nd\na\n')).toEqual({
			added: 1,
			removed: 1,
			approx: false
		});
	});
	it('ignores line endings and a final newline', () => {
		expect(diffLines('a\r\nb\r\n', 'a\nb')).toEqual({ added: 0, removed: 0, approx: false });
	});
	it('agrees with a dynamic-programming LCS on random inputs', () => {
		let seed = 7;
		const rnd = (n: number) => {
			seed = (seed * 1103515245 + 12345) & 0x7fffffff;
			return seed % n;
		};
		const lcs = (a: number[], b: number[]) => {
			const t = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
			for (let i = 1; i <= a.length; i++)
				for (let j = 1; j <= b.length; j++)
					t[i][j] =
						a[i - 1] === b[j - 1] ? t[i - 1][j - 1] + 1 : Math.max(t[i - 1][j], t[i][j - 1]);
			return t[a.length][b.length];
		};
		for (let n = 0; n < 300; n++) {
			const a = Array.from({ length: rnd(14) }, () => rnd(4));
			const b = Array.from({ length: rnd(14) }, () => rnd(4));
			const pairs = myersMatches(a, b)!;
			expect(pairs.length).toBe(lcs(a, b));
			for (let i = 0; i < pairs.length; i++) {
				expect(a[pairs[i][0]]).toBe(b[pairs[i][1]]);
				if (i) {
					expect(pairs[i][0]).toBeGreaterThan(pairs[i - 1][0]);
					expect(pairs[i][1]).toBeGreaterThan(pairs[i - 1][1]);
				}
			}
		}
	});
	it('falls back to a multiset count (flagged approx) beyond the edit limit', () => {
		const a = Array.from({ length: 40 }, (_, i) => `a${i}`).join('\n');
		const b = Array.from({ length: 40 }, (_, i) => `b${i}`).join('\n');
		expect(myersMatches([1, 2, 3], [4, 5, 6], 2)).toBeNull();
		expect(diffLines(a, b, 10)).toEqual({ added: 40, removed: 40, approx: true });
		expect(diffLines('x\ny\nz', 'z\ny\nx', 1)).toEqual({ added: 0, removed: 0, approx: true });
	});
});

describe('normalisation: mechanical cases', () => {
	it('drops await and the drizzle terminal calls', () => {
		expect(
			same(
				'const rows = db.select().from(t).where(eq(t.id, id)).all();',
				'const rows = await db.select().from(t).where(eq(t.id, id));'
			)
		).toBe(true);
		expect(same('db.insert(t).values(v).run();', 'await db.insert(t).values(v);')).toBe(true);
		expect(same('await db.update(t).set(v).execute();', 'db.update(t).set(v);')).toBe(true);
	});
	it('drops async and Promise<T>, including nested and object types', () => {
		expect(
			same(
				'export function f(db: Db): Row[] { return x; }',
				'export async function f(db: Db): Promise<Row[]> { return x; }'
			)
		).toBe(true);
		expect(
			same(
				'const g = (): Map<string, number[]> => m;',
				'const g = async (): Promise<Map<string, number[]>> => m;'
			)
		).toBe(true);
		expect(
			same(
				'function f(): { a: string; b: number } { return o; }',
				'async function f(): Promise<{ a: string; b: number }> { return o; }'
			)
		).toBe(true);
		expect(
			same('db.transaction((tx) => { x(); });', 'await db.transaction(async (tx) => { x(); });')
		).toBe(true);
		expect(norm('function f(): void {}')).toBe(norm('async function f(): Promise<void> {}'));
	});
	it('unwraps first(x) and one(x) with a single argument', () => {
		expect(
			same('const r = db.select().from(t).get();', 'const r = await first(db.select().from(t));')
		).toBe(true);
		expect(
			same(
				'const n = db.select().from(t).get()!.n;',
				'const n = (await one(db.select().from(t))).n;'.replace('.n;', '.n;')
			)
		).toBe(false);
		expect(
			same(
				'const n = db.select().from(t).get()!.n;',
				'const n = (await first(db.select().from(t)))!.n;'
			)
		).toBe(true);
	});
	it('drops parentheses around (await x) only when they are not a call or a condition', () => {
		expect(same('const y = x.get().length;', 'const y = (await x).length;')).toBe(true);
		expect(
			same('if (!buildAccess(db, id)) return;', 'if (!(await buildAccess(db, id))) return;')
		).toBe(true);
		expect(norm('f(await x);')).toBe('f ( x ) ;');
		expect(same('f(x);', 'f(await x);')).toBe(true);
		expect(same('if (x) y();', 'if (await x) y();')).toBe(true);
		expect(same('return (await x);', 'return x;')).toBe(true);
	});
	it('ignores line wrapping and indentation', () => {
		expect(
			same('const r = f(a, b, c);\n', 'const r = await f(\n\t\ta,\n\t\tb,\n\t\tc\n\t);\n')
		).toBe(true);
		expect(
			same('export function f(a: A, b: B): R {}', 'export function f(\n  a: A,\n  b: B\n): R {}')
		).toBe(true);
	});
	it('handles for await and awaited property chains', () => {
		expect(same('for (const x of xs) y(x);', 'for await (const x of xs) y(x);')).toBe(true);
		expect(same('const v = a.b(c).d;', 'const v = (await a.b(c)).d;')).toBe(true);
	});
});

describe('normalisation: things that must stay different', () => {
	it('a changed string, identifier or number', () => {
		expect(same("throw new Error('chapter');", "throw new Error('team');")).toBe(false);
		expect(same('const a = f(x);', 'const a = g(x);')).toBe(false);
		expect(same('const a = 1;', 'const a = 2;')).toBe(false);
		expect(same('function f(db: Db) {}', 'function f(db: DbOrTx) {}')).toBe(false);
	});
	it('an added or removed statement', () => {
		expect(same('a();\nb();', 'a();\nb();\nc();')).toBe(false);
		expect(same('a();\nb();', 'a();\nawait b();\nrequireNotDemo(user);')).toBe(false);
	});
	it('different imports', () => {
		expect(same("import { a } from './x';", "import { a, first } from './x';")).toBe(false);
		expect(same("import { a } from './x';", "import { a } from './y';")).toBe(false);
	});
	it('await inside a string, a template literal or a comment is left alone', () => {
		expect(same("const s = 'await x';", "const s = 'x';")).toBe(false);
		expect(same('const s = `${await x}`;', 'const s = `${x}`;')).toBe(false);
		expect(same('const s = `a await b`;', 'const s = `a b`;')).toBe(false);
		expect(same('// await the result\nf();', '// the result\nf();')).toBe(false);
		expect(same('/* await */ f();', '/* */ f();')).toBe(false);
		expect(norm("const s = 'async';")).toBe("const s = 'async' ;");
	});
	it('methods and keys named await, async, get, run are not terminal calls or keywords', () => {
		expect(norm('o.async(x);')).toBe('o . async ( x ) ;');
		expect(norm('const o = { await: 1 };')).toBe('const o = { await : 1 } ;');
		expect(same('m.get(k);', 'm;')).toBe(false);
		expect(same('const v = m.get(k);', 'const v = m;')).toBe(false);
		expect(same('x.run(a);', 'x;')).toBe(false);
	});
	it('first(a, b) with two arguments and any other function stays', () => {
		expect(same('const r = q(1);', 'const r = first(q, 1);')).toBe(false);
		expect(same('const r = q;', 'const r = pick(q);')).toBe(false);
		expect(same('const r = list.first;', 'const r = first(list);')).toBe(false);
	});
	it('Promise.all and a Promise that is not a type argument stay', () => {
		expect(same('const r = [a(), b()];', 'const r = await Promise.all([a(), b()]);')).toBe(false);
		// `new Promise<void>(...)` loses only the Promise wrapper, so it is not equal to `new Promise(...)`.
		expect(same('x = new Promise((r) => r());', 'x = new Promise<void>((r) => r());')).toBe(false);
	});
	it('destructuring changes keep a file different', () => {
		expect(
			same(
				'const row = db.insert(t).values(v).returning().get();',
				'const [row] = await db.insert(t).values(v).returning();'
			)
		).toBe(false);
	});
	it('a regex literal with a quote does not swallow code', () => {
		const a = 'const re = /[\'"]/;\nconst x = f();\n';
		expect(same(a, 'const re = /[\'"]/;\nconst x = await f();\n')).toBe(true);
		expect(same(a, 'const re = /[\'"]/;\nconst x = g();\n')).toBe(false);
	});
	it('reordering is a change', () => {
		expect(same('a();\nb();', 'b();\na();')).toBe(false);
	});
});

describe('normalisation: Svelte files', () => {
	const p = 'C.svelte';
	it('normalises <script> blocks and compares markup line by line', () => {
		const a = '<script lang="ts">\n\tlet x = f();\n</script>\n\n<p>{x}</p>\n';
		const b = '<script lang="ts">\n\tlet x = await f();\n</script>\n\n<p>{x}</p>\n';
		expect(same(a, b, p)).toBe(true);
		expect(same(a, b.replace('<p>{x}</p>', '<p>{x}!</p>'), p)).toBe(false);
		expect(same(a, a.replace('<p>', '<div>').replace('</p>', '</div>'), p)).toBe(false);
	});
	it('does not normalise await in markup', () => {
		const a = '<script>\n\tlet x = 1;\n</script>\n{#await promise}\n<p>x</p>\n{/await}\n';
		const b = '<script>\n\tlet x = 1;\n</script>\n{#if promise}\n<p>x</p>\n{/if}\n';
		expect(same(a, b, p)).toBe(false);
	});
	it('markup apostrophes do not break script tokenising', () => {
		const a = "<p>don't</p>\n<script>\n\tlet a = f();\n</script>\n";
		const b = "<p>don't</p>\n<script>\n\tlet a = await f();\n</script>\n";
		expect(same(a, b, p)).toBe(true);
	});
	it('blank-line and trailing-space differences in markup are ignored', () => {
		expect(same('<p>a</p>\n\n<p>b</p>\n', '<p>a</p>   \n<p>b</p>\n', p)).toBe(true);
	});
});

describe('normalised changed-line counts', () => {
	it('counts only lines holding a real change', () => {
		const a = 'const a = f(x);\nconst b = g(y);\nconst c = h(z);\n';
		const wrapped = 'const a = await f(\n\tx\n);\nconst b = g(y);\nconst c = h(z);\n';
		expect(diffNormalized('a.ts', a, wrapped)).toEqual({ added: 0, removed: 0, approx: false });
		const changed = 'const a = await f(\n\tx\n);\nconst b = G(y);\nconst c = h(z);\n';
		expect(diffNormalized('a.ts', a, changed)).toEqual({ added: 1, removed: 1, approx: false });
		const added = 'const a = f(x);\nconst b = g(y);\nconst c = h(z);\nrequireNotDemo(u);\n';
		expect(diffNormalized('a.ts', a, added)).toEqual({ added: 1, removed: 0, approx: false });
	});
	it('counts the lines of a multi-line token once each', () => {
		const a = 'const s = `a\nb\nc`;\n';
		const b = 'const s = `a\nB\nc`;\n';
		expect(diffNormalized('a.ts', a, b)).toEqual({ added: 3, removed: 3, approx: false });
	});
});

describe('tokenize', () => {
	it('keeps template literals, strings and comments whole', () => {
		const t = tokenize("a = `x ${'}' + `y`} z`; // c\n/* d   e */ 'q\\'w'").map((x) => x.text);
		expect(t).toEqual(['a', '=', "`x ${'}' + `y`} z`", ';', '// c', '/* d e */', "'q\\'w'"]);
	});
	it('numbers lines from the first line given', () => {
		const t = tokenize('a\nb', 10);
		expect(t.map((x) => x.line)).toEqual([10, 11]);
	});
	it('treats an unterminated quote as punctuation instead of swallowing the file', () => {
		expect(tokenize("it's\nf();").map((x) => x.text)).toEqual(['it', "'", 's', 'f', '(', ')', ';']);
	});
	it('normalizeTokens leaves a Promise< without a closing > alone', () => {
		const t = normalizeTokens(tokenize('const a = Promise<'));
		expect(t.map((x) => x.text)).toEqual(['const', 'a', '=', 'Promise', '<']);
	});
});

describe('classifyFile', () => {
	const buf = (s: string) => Buffer.from(s);
	it('identical, one-sided and binary files', () => {
		expect(classifyFile('a.ts', buf('x'), buf('x')).class).toBe('identical');
		expect(classifyFile('a.ts', buf('x'), null).class).toBe('only-here');
		expect(classifyFile('a.ts', null, buf('x')).class).toBe('only-there');
		const bin = classifyFile('a.glb', Buffer.from([0, 1, 2]), Buffer.from([0, 1, 3]));
		expect(bin).toEqual({ class: 'different', binary: true });
		expect(classifyFile('a.glb', Buffer.from([0, 1, 2]), Buffer.from([0, 1, 2])).class).toBe(
			'identical'
		);
	});
	it('mechanical vs different', () => {
		const m = classifyFile('a.ts', buf('const a = f();\n'), buf('const a = await f();\n'));
		expect(m.class).toBe('mechanical');
		expect(m.raw).toEqual({ added: 1, removed: 1, approx: false });
		expect(m.norm).toEqual({ added: 0, removed: 0, approx: false });
		const d = classifyFile('a.ts', buf('const a = f();\n'), buf('const a = await g();\n'));
		expect(d.class).toBe('different');
		expect(d.norm).toEqual({ added: 1, removed: 1, approx: false });
	});
	it('does not normalise files that are not code', () => {
		const r = classifyFile('a.json', buf('{"a": 1}\n'), buf('{"a":\n await}\n'));
		expect(r.class).toBe('different');
		expect(classifyFile('a.md', buf('x await y\n'), buf('x y\n')).class).toBe('different');
		expect(classifyFile('a.css', buf('a {}\n'), buf('a {}\n\n')).class).toBe('different');
	});
	it('throws when the file is on neither side', () => {
		expect(() => classifyFile('a.ts', null, null)).toThrow();
	});
});

describe('intended differences', () => {
	const entries: IntendedEntry[] = [
		{ pattern: 'src/a/**', side: 'there', reason: 'r', confirm: false },
		{ pattern: 'src/b/**', side: 'both', reason: 'r', confirm: true },
		{ pattern: 'src/c/**', side: 'here', reason: 'r', confirm: false },
		{ pattern: 'src/**', side: 'both', reason: 'catch', confirm: false }
	];
	it('matches by glob and side', () => {
		expect(intendedIndex(entries, 'src/a/x.ts', 'only-there')).toBe(0);
		expect(intendedIndex(entries, 'src/a/x.ts', 'only-here')).toBe(-1);
		expect(intendedIndex(entries, 'src/b/x.ts', 'different')).toBe(1);
		expect(intendedIndex(entries, 'src/b/x.ts', 'only-there')).toBe(-1);
		expect(intendedIndex(entries, 'src/c/x.ts', 'only-here')).toBe(2);
		expect(intendedIndex(entries, 'src/z/x.ts', 'different')).toBe(3);
	});
	it('identical and mechanical files are never intended', () => {
		expect(intendedIndex(entries, 'src/b/x.ts', 'identical')).toBe(-1);
		expect(intendedIndex(entries, 'src/b/x.ts', 'mechanical')).toBe(-1);
	});
	it('validates the committed list', () => {
		const raw = JSON.parse(
			readFileSync(new URL('../../../scripts/edition-drift.intended.json', import.meta.url), 'utf8')
		);
		const list = validateIntended(raw);
		expect(list.length).toBeGreaterThan(5);
		for (const e of list) {
			expect(e.reason.length).toBeGreaterThan(10);
			// No machine paths or private values in a public file.
			expect(JSON.stringify(e)).not.toMatch(MACHINE_PATH);
		}
		expect(list.some((e) => e.pattern === 'src/routes/(site)/**' && e.side === 'there')).toBe(true);
	});
	it('rejects malformed entries', () => {
		expect(() => validateIntended({})).toThrow();
		expect(() =>
			validateIntended([{ pattern: 'a', side: 'x', reason: 'r', confirm: true }])
		).toThrow(/side/);
		expect(() => validateIntended([{ pattern: 'a', side: 'here', reason: 'r' }])).toThrow(
			/confirm/
		);
		expect(() =>
			validateIntended([{ pattern: '', side: 'here', reason: 'r', confirm: false }])
		).toThrow(/pattern/);
	});
});

describe('trees and the command line', () => {
	const root = mkdtempSync(join(tmpdir(), 'edition-drift-'));
	afterAll(() => rmSync(root, { recursive: true, force: true }));

	function write(base: string, files: Record<string, string | Buffer>) {
		for (const [path, content] of Object.entries(files)) {
			const full = join(base, path);
			mkdirSync(join(full, '..'), { recursive: true });
			writeFileSync(full, content);
		}
	}
	const here = join(root, 'here');
	const other = join(root, 'other');
	write(here, {
		'src/lib/domain/same.ts': 'export const a = 1;\n',
		'src/lib/domain/mech.ts': 'export function f(): void { return g(); }\n',
		'src/lib/domain/diff.ts': 'export const a = 1;\nexport const b = 2;\n',
		'src/lib/server/access.ts': 'export const x = 1;\n',
		'src/lib/server/db/index.ts': 'sqlite\n',
		'src/lib/server/spoolman/client.ts': 'spoolman\n',
		'src/lib/server/builds/only-here.ts': 'x\n',
		'src/routes/(app)/page.svelte': '<p>a</p>\n',
		'e2e/one.spec.ts': 'test();\n',
		'src/logo.png': Buffer.from([0, 1, 2, 3]),
		'src/stale.ts': 'x\n'
	});
	write(other, {
		'src/lib/domain/same.ts': 'export const a = 1;\n',
		'src/lib/domain/mech.ts': 'export async function f(): Promise<void> { return await g(); }\n',
		'src/lib/domain/diff.ts': 'export const a = 1;\nexport const b = 3;\n',
		'src/lib/server/access.ts': 'export const x = 1;\n',
		'src/lib/server/db/index.ts': 'postgres\n',
		'src/routes/(site)/+page.svelte': '<h1>Home</h1>\n',
		'src/routes/(app)/page.svelte': '<p>a</p>\n',
		'e2e/one.spec.ts': 'test();\n',
		'e2e/two.spec.ts': 'test2();\n',
		'src/logo.png': Buffer.from([0, 1, 2, 4]),
		'src/stale.ts': 'x\n'
	});
	const intended: IntendedEntry[] = [
		{ pattern: 'src/routes/(site)/**', side: 'there', reason: 'landing page', confirm: false },
		{ pattern: 'src/lib/server/db/**', side: 'both', reason: 'storage layer', confirm: false },
		{ pattern: 'src/lib/server/spoolman/**', side: 'here', reason: 'spoolman', confirm: true },
		{ pattern: 'src/nothing/**', side: 'here', reason: 'matches nothing', confirm: true }
	];

	it('lists files below src and e2e only', async () => {
		write(here, { 'docs/readme.md': 'x', 'node_modules/y.js': 'y' });
		expect((await listFiles(here)).filter((p) => p.startsWith('src/lib/domain'))).toEqual([
			'src/lib/domain/diff.ts',
			'src/lib/domain/mech.ts',
			'src/lib/domain/same.ts'
		]);
		expect((await listFiles(here)).some((p) => p.startsWith('docs/'))).toBe(false);
	});

	it('classifies and summarises per area, separating intended from unexplained', async () => {
		const r = await compareTrees(here, other, intended);
		const byPath = Object.fromEntries(r.files.map((f) => [f.path, f]));
		expect(byPath['src/lib/domain/same.ts'].class).toBe('identical');
		expect(byPath['src/lib/domain/mech.ts'].class).toBe('mechanical');
		expect(byPath['src/lib/domain/diff.ts'].class).toBe('different');
		expect(byPath['src/lib/domain/diff.ts'].intended).toBeNull();
		expect(byPath['src/lib/server/db/index.ts']).toMatchObject({ class: 'different', intended: 1 });
		expect(byPath['src/lib/server/spoolman/client.ts']).toMatchObject({
			class: 'only-here',
			intended: 2
		});
		expect(byPath['src/routes/(site)/+page.svelte']).toMatchObject({
			class: 'only-there',
			intended: 0
		});
		expect(byPath['src/lib/server/builds/only-here.ts']).toMatchObject({
			class: 'only-here',
			intended: null
		});
		expect(byPath['e2e/two.spec.ts']).toMatchObject({ class: 'only-there', intended: null });
		expect(byPath['src/logo.png']).toMatchObject({ class: 'different', binary: true });
		const domain = r.areas.find((a) => a.area === 'src/lib/domain')!;
		expect(domain).toMatchObject({ files: 3, identical: 1, mechanical: 1, different: 1 });
		expect(domain.normAdded + domain.normRemoved).toBe(2);
		const db = r.areas.find((a) => a.area === 'src/lib/server/db')!;
		expect(db).toMatchObject({ different: 0, intended: 1, intendedDifferent: 1 });
		expect(r.total).toMatchObject({
			files: 13,
			identical: 5,
			mechanical: 1,
			different: 2,
			onlyHere: 1,
			onlyThere: 1,
			intended: 3
		});
		expect(r.byRoot.e2e.files).toBe(2);
		expect(r.intended.map((e) => e.matchedFiles)).toEqual([1, 1, 1, 0]);
		// Areas come out in report order: server files before the server sub-folders.
		const order = r.areas.map((a) => a.area);
		expect(order.indexOf('src/lib/server (files)')).toBeLessThan(
			order.indexOf('src/lib/server/builds')
		);
		expect(order.indexOf('src/lib/server/builds')).toBeLessThan(order.indexOf('src/lib/server/db'));
		expect(order.indexOf('src/routes')).toBeLessThan(order.indexOf('e2e'));
	});

	it('prints the intended list with its flags and warns about a pattern matching nothing', async () => {
		const text = renderText(await compareTrees(here, other, intended), { top: 5, listFiles: true });
		expect(text).toContain('[TO CONFIRM]');
		expect(text).toContain('WARNING: intended pattern #4 matched no file: src/nothing/**');
		expect(text).not.toContain('WARNING: intended pattern #1');
		expect(text).toContain('src/lib/domain/diff.ts');
		expect(text).toContain('All files');
		expect(text).toContain('TOTAL');
		expect(text).not.toMatch(MACHINE_PATH);
	});

	it('limits the largest-files list with --top', async () => {
		const many: Record<string, string> = {};
		const manyOther: Record<string, string> = {};
		for (let i = 0; i < 5; i++) {
			many[`src/lib/client/f${i}.ts`] = `export const v = ${'x'.repeat(i + 1)};\n`;
			manyOther[`src/lib/client/f${i}.ts`] = `export const w = ${'y'.repeat(i + 1)};\n`;
		}
		const a = join(root, 'topa');
		const b = join(root, 'topb');
		write(a, many);
		write(b, manyOther);
		const text = renderText(await compareTrees(a, b, []), { top: 2 });
		expect(text.match(/src\/lib\/client\/f\d\.ts/g)).toHaveLength(2);
	});

	it('parses arguments', () => {
		expect(parseArgs(['--other', '/x', '--json', '--top', '3', '--files']).options).toMatchObject({
			other: '/x',
			json: true,
			top: 3,
			files: true
		});
		expect(parseArgs(['--top', 'x']).error).toMatch(/--top/);
		expect(parseArgs(['--bogus']).error).toMatch(/unknown/);
		expect(parseArgs(['--other']).error).toMatch(/needs a value/);
	});

	async function run(argv: string[]) {
		let out = '';
		let err = '';
		const code = await main(argv, {
			out: (s) => (out += s),
			err: (s) => (err += s)
		});
		return { code, out, err };
	}

	it('exits non-zero with a clear message without --other or without a checkout', async () => {
		const missing = await run(['--here', here]);
		expect(missing.code).not.toBe(0);
		expect(missing.err).toContain('--other');
		const notCheckout = await run(['--here', here, '--other', join(root, 'does-not-exist')]);
		expect(notCheckout.code).not.toBe(0);
		expect(notCheckout.err).toContain('not a checkout');
		expect((await run(['--help'])).code).toBe(0);
	});

	it('writes JSON to stdout and to --out, exit code 0', async () => {
		const intendedFile = join(root, 'intended.json');
		writeFileSync(intendedFile, JSON.stringify(intended));
		const outFile = join(root, 'report.json');
		const r = await run([
			'--here',
			here,
			'--other',
			other,
			'--intended',
			intendedFile,
			'--json',
			'--out',
			outFile
		]);
		expect(r.code).toBe(0);
		const parsed = JSON.parse(readFileSync(outFile, 'utf8'));
		expect(parsed.total.files).toBe(13);
		expect(JSON.parse(r.out)).toEqual(parsed);
		expect(JSON.stringify(parsed)).not.toContain(root);
	});
});
