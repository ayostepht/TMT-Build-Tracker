#!/usr/bin/env node
// Edition drift report: compares this checkout (self-hosted edition, SQLite, synchronous Drizzle
// calls) with a checkout of the hosted edition (Postgres, asynchronous) and says, per file, how
// far apart they are. A report, not a check: it exits 0 whenever it could read both trees.
//
//   node scripts/edition-drift.mjs --other <hosted checkout> [--here <path>] [--json]
//        [--out <file>] [--top N] [--files] [--help]
//
// Compared: `src/**` and `e2e/**`. No network, no child processes, Node built-ins only; the only
// writes are stdout and the optional `--out` file.
//
// Classes (per file path that exists in at least one tree)
//   identical   byte-identical (binary files: equal bytes).
//   mechanical  different bytes, but equal after the normalisation below (sync/async mechanics).
//   different   anything else (text: raw and normalised changed-line counts; binary: bytes only).
//   only here / only there   the path exists in one tree only.
// A different / only-here / only-there file that matches an entry of
// `scripts/edition-drift.intended.json` is "intended"; the rest is "unexplained", the number to
// drive down. Identical and mechanical files are never counted as intended.
//
// Normalisation (code files only: .ts .js .mjs .cjs .mts .cts and the <script> blocks of .svelte).
// Both files are tokenised (comments, strings, template literals and regex literals are single
// tokens, compared exactly except that comments have their whitespace runs collapsed), so line
// wrapping and indentation never matter: the comparison is of token streams. Then, token by token:
//   1. `await` is dropped (not after `.`/`?.`, not as an object key).
//   2. `async` is dropped (not after `.`/`?.`, not as a name).
//   3. `Promise<T>` becomes `T` (only when the closing `>` is found).
//   4. Drizzle terminal calls with no arguments are dropped: `.run()` `.all()` `.get()`
//      `.execute()`.
//   5. The hosted helpers `first(x)` / `one(x)` (they replace `.get()`) are unwrapped to `x`, only
//      with a single argument.
//   6. `(await x)` loses its parentheses when they follow an operator, an opening bracket or
//      `return`/`typeof`/`void`/`throw`/`yield`/`case` (not when they are a call's parentheses).
// Nothing else is touched: identifiers (`Db` vs `DbOrTx`), strings, import paths, wording, added or
// removed statements, `const [row] = ...` vs `.get()` destructuring and so on keep a file
// "different". `await` inside a template literal, string or comment is never touched (those are
// single tokens). In .svelte files only <script> blocks are normalised; the markup and styles are
// compared line by line (blank lines skipped, trailing whitespace ignored), so `{#await}` or
// `{await x}` in markup keeps a file different. Rules 4 and 5 look at shape only, they do not check
// that the call is a Drizzle call: a `.get()` on something else would be dropped on both sides alike,
// and a real difference could only hide if one side dropped such a call and the other had nothing.
// When in doubt a file stays "different".
//
// Changed lines: `raw` is a line diff (Myers) of the two files as they are; `norm` is the
// same count after normalisation: the number of distinct lines holding a token that has no
// counterpart on the other side, per side. Diffs larger than MAX_EDIT edits fall back to a
// multiset comparison (an underestimate, flagged `approx`).
//
// Glob syntax (intended list): `**` any characters including `/` (`**/` also matches nothing),
// `*` any characters except `/`, `?` one character except `/`; everything else is literal,
// including `(`, `)`, `[` and `]`, so SvelteKit route groups and `[id]` work as written. `{a,b}` (with a
// comma, no nesting) is an alternation; any other brace is literal.
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, sep } from 'node:path';

/** Trees compared, relative to a checkout root. */
export const COMPARED_ROOTS = ['src', 'e2e'];

/** Files with these extensions are normalised as code (.svelte: script blocks only). */
const CODE_EXT = /\.(?:ts|js|mjs|cjs|mts|cts)$/;
const SVELTE_EXT = /\.svelte$/;

/** Above this many edits the line/token diff gives up exactly and compares multisets. */
export const MAX_EDIT = 3000;

/** Area labels in report order. */
export const AREAS = [
	'src/lib/domain',
	'src/lib/components',
	'src/lib/client',
	'src/lib/server (files)',
	'src/lib/server/*',
	'src/routes',
	'e2e',
	'other src'
];

/** Report group of a path (forward slashes, relative to the checkout root). */
export function areaOf(path) {
	const p = path.split(sep).join('/');
	if (p.startsWith('e2e/')) return 'e2e';
	if (p.startsWith('src/lib/domain/')) return 'src/lib/domain';
	if (p.startsWith('src/lib/components/')) return 'src/lib/components';
	if (p.startsWith('src/lib/client/')) return 'src/lib/client';
	if (p.startsWith('src/routes/')) return 'src/routes';
	if (p.startsWith('src/lib/server/')) {
		const rest = p.slice('src/lib/server/'.length);
		const slash = rest.indexOf('/');
		return slash === -1 ? 'src/lib/server (files)' : `src/lib/server/${rest.slice(0, slash)}`;
	}
	return 'other src';
}

/** Sort key of an area label in report order (server sub-areas alphabetical after the files). */
function areaRank(area) {
	const i = AREAS.indexOf(area);
	if (i !== -1) return [i, ''];
	if (area.startsWith('src/lib/server/')) return [AREAS.indexOf('src/lib/server/*'), area];
	return [AREAS.length, area];
}

// ---------------------------------------------------------------------------------------------
// Glob matching

/** Regex source of a glob without braces. */
function globBody(glob) {
	let re = '';
	for (let i = 0; i < glob.length; i++) {
		const c = glob[i];
		if (c === '*') {
			if (glob[i + 1] === '*') {
				if (glob[i + 2] === '/') {
					re += '(?:.*/)?';
					i += 2;
				} else {
					re += '.*';
					i += 1;
				}
			} else re += '[^/]*';
		} else if (c === '?') re += '[^/]';
		else re += c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
	}
	return re;
}

/** Compiles a glob (see the header) to a RegExp over a forward-slash path. */
export function globToRegExp(glob) {
	// {a,b} is an alternation when it holds a comma (no nesting); any other brace is literal.
	const parts = glob.split(/(\{[^{}]*,[^{}]*\})/);
	const re = parts
		.map((part) =>
			/^\{[^{}]*,[^{}]*\}$/.test(part)
				? `(?:${part.slice(1, -1).split(',').map(globBody).join('|')})`
				: globBody(part)
		)
		.join('');
	return new RegExp(`^${re}$`);
}

const globCache = new Map();

export function globMatch(glob, path) {
	let re = globCache.get(glob);
	if (!re) globCache.set(glob, (re = globToRegExp(glob)));
	return re.test(path);
}

// ---------------------------------------------------------------------------------------------
// Line diff (Myers)

/**
 * Longest common subsequence of two integer arrays as matched index pairs, by Myers' O(ND)
 * algorithm. Returns null when more than `maxEdit` edits are needed.
 */
export function myersMatches(a, b, maxEdit = MAX_EDIT) {
	const n = a.length;
	const m = b.length;
	let start = 0;
	while (start < n && start < m && a[start] === b[start]) start++;
	let endA = n;
	let endB = m;
	while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
		endA--;
		endB--;
	}
	const pairs = [];
	for (let i = 0; i < start; i++) pairs.push([i, i]);
	const N = endA - start;
	const M = endB - start;
	if (N > 0 && M > 0) {
		const max = Math.min(N + M, maxEdit);
		const offset = max + 1;
		const v = new Int32Array(2 * max + 3);
		// trace[d] is v as it was before round d, restricted to the diagonals round d reads.
		const trace = [];
		let found = -1;
		for (let d = 0; d <= max && found < 0; d++) {
			trace.push(v.slice(offset - d - 1, offset + d + 2));
			for (let k = -d; k <= d; k += 2) {
				let x;
				if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) x = v[offset + k + 1];
				else x = v[offset + k - 1] + 1;
				let y = x - k;
				while (x < N && y < M && a[start + x] === b[start + y]) {
					x++;
					y++;
				}
				v[offset + k] = x;
				if (x >= N && y >= M) {
					found = d;
					break;
				}
			}
		}
		if (found < 0) return null;
		// Walk back through the trace collecting the diagonal (matching) runs.
		const mid = [];
		let x = N;
		let y = M;
		for (let d = found; d > 0; d--) {
			const vv = trace[d];
			const at = (k) => vv[k + d + 1];
			const k = x - y;
			const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
			const prevX = at(prevK);
			const prevY = prevX - prevK;
			// The edit moves to (afterX, afterY); the rest up to (x, y) is a diagonal run.
			const afterX = prevK === k + 1 ? prevX : prevX + 1;
			const afterY = afterX - k;
			while (x > afterX && y > afterY) {
				x--;
				y--;
				mid.push([start + x, start + y]);
			}
			x = prevX;
			y = prevY;
		}
		while (x > 0 && y > 0) {
			x--;
			y--;
			mid.push([start + x, start + y]);
		}
		mid.reverse();
		for (const p of mid) pairs.push(p);
	}
	for (let i = 0; i < n - endA; i++) pairs.push([endA + i, endB + i]);
	return pairs;
}

/** Interns strings to integers (shared table so equal strings share an id). */
function intern(listA, listB) {
	const ids = new Map();
	const f = (s) => {
		let id = ids.get(s);
		if (id === undefined) {
			id = ids.size;
			ids.set(s, id);
		}
		return id;
	};
	return [listA.map(f), listB.map(f)];
}

/** Which entries of `a` and `b` have no counterpart: { unmatchedA: Set, unmatchedB: Set, approx }. */
function unmatched(a, b, maxEdit = MAX_EDIT) {
	const [ia, ib] = intern(a, b);
	const pairs = myersMatches(ia, ib, maxEdit);
	if (pairs) {
		const ma = new Set(pairs.map((p) => p[0]));
		const mb = new Set(pairs.map((p) => p[1]));
		return {
			unmatchedA: new Set(ia.map((_, i) => i).filter((i) => !ma.has(i))),
			unmatchedB: new Set(ib.map((_, i) => i).filter((i) => !mb.has(i))),
			approx: false
		};
	}
	// Too different for an exact diff: multiset comparison, order ignored (an underestimate).
	const left = new Map();
	for (const x of ib) left.set(x, (left.get(x) ?? 0) + 1);
	const unmatchedA = new Set();
	const usedA = [];
	ia.forEach((x, i) => {
		const c = left.get(x) ?? 0;
		if (c > 0) {
			left.set(x, c - 1);
			usedA.push(x);
		} else unmatchedA.add(i);
	});
	const rest = new Map();
	for (const x of usedA) rest.set(x, (rest.get(x) ?? 0) + 1);
	const unmatchedB = new Set();
	ib.forEach((x, i) => {
		const c = rest.get(x) ?? 0;
		if (c > 0) rest.set(x, c - 1);
		else unmatchedB.add(i);
	});
	return { unmatchedA, unmatchedB, approx: true };
}

/** Splits text into lines (\r\n and \n; a final newline does not add an empty line). */
export function splitLines(text) {
	if (text === '') return [];
	const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
	if (lines[lines.length - 1] === '') lines.pop();
	return lines;
}

/** Line diff counts of two texts: { added, removed, approx } (added = lines only in b). */
export function diffLines(textA, textB, maxEdit = MAX_EDIT) {
	const a = splitLines(textA);
	const b = splitLines(textB);
	const { unmatchedA, unmatchedB, approx } = unmatched(a, b, maxEdit);
	return { added: unmatchedB.size, removed: unmatchedA.size, approx };
}

// ---------------------------------------------------------------------------------------------
// Tokenising and normalising

const KEYWORDS_BEFORE_REGEX = new Set([
	'return',
	'typeof',
	'void',
	'delete',
	'throw',
	'case',
	'in',
	'of',
	'instanceof',
	'new',
	'else',
	'do',
	'yield',
	'await'
]);
const MULTI_PUNCT = [
	'...',
	'===',
	'!==',
	'=>',
	'?.',
	'??',
	'&&',
	'||',
	'==',
	'!=',
	'<=',
	'>=',
	'++',
	'--'
];
const IDENT_START = /[\p{L}\p{N}_$#@]/u;

/** Skips a quoted string starting at `i`; returns the end index (exclusive) or -1 when unterminated. */
function scanString(src, i) {
	const q = src[i];
	for (let j = i + 1; j < src.length; j++) {
		const c = src[j];
		if (c === '\\') j++;
		else if (c === q) return j + 1;
		else if (c === '\n') return -1;
	}
	return -1;
}

/** Skips a template literal (with nested `${ }`); returns the end index (exclusive) or -1. */
function scanTemplate(src, i) {
	for (let j = i + 1; j < src.length; j++) {
		const c = src[j];
		if (c === '\\') j++;
		else if (c === '`') return j + 1;
		else if (c === '$' && src[j + 1] === '{') {
			let depth = 1;
			j += 2;
			for (; j < src.length && depth > 0; j++) {
				const d = src[j];
				if (d === '{') depth++;
				else if (d === '}') depth--;
				else if (d === "'" || d === '"') {
					const e = scanString(src, j);
					if (e === -1) return -1;
					j = e - 1;
				} else if (d === '`') {
					const e = scanTemplate(src, j);
					if (e === -1) return -1;
					j = e - 1;
				}
			}
			j--;
		}
	}
	return -1;
}

/** Skips a regex literal starting at the `/` at `i`; returns the end index (with flags) or -1. */
function scanRegex(src, i) {
	let inClass = false;
	for (let j = i + 1; j < src.length; j++) {
		const c = src[j];
		if (c === '\n') return -1;
		if (c === '\\') j++;
		else if (c === '[') inClass = true;
		else if (c === ']') inClass = false;
		else if (c === '/' && !inClass) {
			j++;
			while (j < src.length && /[a-z]/i.test(src[j])) j++;
			return j;
		}
	}
	return -1;
}

/**
 * Tokenises TypeScript/JavaScript. Returns [{ text, line, endLine }]; `line` numbers start at
 * `firstLine` (for script blocks inside a .svelte file). Whitespace is dropped.
 */
export function tokenize(src, firstLine = 1) {
	const tokens = [];
	let line = firstLine;
	let i = 0;
	const push = (text, from, to) => {
		const startLine = line;
		for (let k = from; k < to; k++) if (src[k] === '\n') line++;
		tokens.push({ text, line: startLine, endLine: line });
		i = to;
	};
	while (i < src.length) {
		const c = src[i];
		if (c === '\n') {
			line++;
			i++;
		} else if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v') i++;
		else if (c === '/' && src[i + 1] === '/') {
			let e = src.indexOf('\n', i);
			if (e === -1) e = src.length;
			push(src.slice(i, e).trimEnd(), i, e);
		} else if (c === '/' && src[i + 1] === '*') {
			let e = src.indexOf('*/', i + 2);
			e = e === -1 ? src.length : e + 2;
			push(src.slice(i, e).replace(/\s+/g, ' '), i, e);
		} else if (c === "'" || c === '"') {
			const e = scanString(src, i);
			if (e === -1) push(c, i, i + 1);
			else push(src.slice(i, e), i, e);
		} else if (c === '`') {
			const e = scanTemplate(src, i);
			if (e === -1) push(c, i, i + 1);
			else push(src.slice(i, e), i, e);
		} else if (c === '/') {
			const prev = tokens.length ? tokens[tokens.length - 1].text : '';
			const regexAllowed =
				prev === '' ||
				KEYWORDS_BEFORE_REGEX.has(prev) ||
				(!IDENT_START.test(prev[prev.length - 1]) &&
					!')]}\'"`'.includes(prev[prev.length - 1]) &&
					!prev.startsWith('//') &&
					!prev.startsWith('/*'));
			const e = regexAllowed ? scanRegex(src, i) : -1;
			if (e === -1) push('/', i, i + 1);
			else push(src.slice(i, e), i, e);
		} else if (IDENT_START.test(c)) {
			let e = i + 1;
			while (e < src.length && IDENT_START.test(src[e])) e++;
			push(src.slice(i, e), i, e);
		} else {
			const multi = MULTI_PUNCT.find((p) => src.startsWith(p, i));
			push(multi ?? c, i, i + (multi ? multi.length : 1));
		}
	}
	return tokens;
}

const OPENERS = { '(': ')', '[': ']', '{': '}' };
const PAREN_OK_AFTER_KEYWORD = new Set(['return', 'typeof', 'void', 'throw', 'yield', 'case']);

/** Index of the token closing the `(` `[` `{` at `open`, or -1. */
function matchingClose(tokens, open) {
	let depth = 0;
	for (let i = open; i < tokens.length; i++) {
		const t = tokens[i].text;
		if (t === '(' || t === '[' || t === '{') depth++;
		else if (t === ')' || t === ']' || t === '}') {
			depth--;
			if (depth === 0) return i;
		}
	}
	return -1;
}

/** Index of the `>` closing the `<` at `open` (generic arguments), or -1. */
function matchingAngle(tokens, open) {
	let depth = 0;
	for (let i = open; i < tokens.length; i++) {
		const t = tokens[i].text;
		if (t === '<') depth++;
		else if (t === '>') {
			depth--;
			if (depth === 0) return i;
		} else if (t === ';' && depth > 0 && tokens[i - 1]?.text !== '}') {
			// A `;` at generic depth outside an object type: not a type argument list.
			let inBrace = 0;
			for (let k = open; k < i; k++) {
				if (tokens[k].text === '{') inBrace++;
				else if (tokens[k].text === '}') inBrace--;
			}
			if (inBrace <= 0) return -1;
		}
	}
	return -1;
}

/**
 * Applies the sync/async normalisation (see the header) to a token list and returns the tokens
 * that remain.
 */
export function normalizeTokens(tokens) {
	const drop = new Array(tokens.length).fill(false);
	const text = (i) => tokens[i]?.text;
	const isDot = (i) => text(i) === '.' || text(i) === '?.';
	// 1-2: await / async
	for (let i = 0; i < tokens.length; i++) {
		const t = text(i);
		if (t === 'await' && !isDot(i - 1) && text(i + 1) !== ':' && text(i + 1) !== ',')
			drop[i] = true;
		if (
			t === 'async' &&
			!isDot(i - 1) &&
			![':', ',', ')', '=', ';', '.', undefined].includes(text(i + 1))
		)
			drop[i] = true;
	}
	// 3: Promise<T> -> T
	for (let i = 0; i < tokens.length; i++) {
		if (text(i) === 'Promise' && text(i + 1) === '<' && !isDot(i - 1)) {
			const close = matchingAngle(tokens, i + 1);
			if (close !== -1) {
				drop[i] = true;
				drop[i + 1] = true;
				drop[close] = true;
			}
		}
	}
	// 4: .run() .all() .get() .execute()
	for (let i = 0; i + 3 < tokens.length; i++) {
		if (
			text(i) === '.' &&
			['run', 'all', 'get', 'execute'].includes(text(i + 1)) &&
			text(i + 2) === '(' &&
			text(i + 3) === ')'
		) {
			drop[i] = drop[i + 1] = drop[i + 2] = drop[i + 3] = true;
		}
	}
	// 5: first(x) / one(x) -> x (single argument)
	for (let i = 0; i + 1 < tokens.length; i++) {
		if (
			(text(i) === 'first' || text(i) === 'one') &&
			text(i + 1) === '(' &&
			!isDot(i - 1) &&
			text(i - 1) !== 'function'
		) {
			const close = matchingClose(tokens, i + 1);
			if (close === -1) continue;
			let depth = 0;
			let comma = false;
			for (let k = i + 2; k < close; k++) {
				const t = text(k);
				if (t in OPENERS) depth++;
				else if (t === ')' || t === ']' || t === '}') depth--;
				else if (t === ',' && depth === 0) comma = true;
			}
			if (!comma && close > i + 2) {
				drop[i] = drop[i + 1] = drop[close] = true;
			}
		}
	}
	// 6: (await x) -> x, when the parentheses do not belong to a call, `if (`, etc.
	for (let i = 0; i + 1 < tokens.length; i++) {
		if (text(i) !== '(' || drop[i]) continue;
		let k = i + 1;
		while (k < tokens.length && drop[k] && text(k) !== '(') k++;
		if (!(k > i + 1 && text(i + 1) === 'await')) continue;
		let p = i - 1;
		while (p >= 0 && drop[p]) p--;
		const prev = p >= 0 ? text(p) : undefined;
		const prevOk =
			prev === undefined ||
			PAREN_OK_AFTER_KEYWORD.has(prev) ||
			(!IDENT_START.test(prev[prev.length - 1]) &&
				![')', ']', '}', '>', "'", '"', '`'].includes(prev[prev.length - 1]) &&
				!prev.startsWith('//') &&
				!prev.startsWith('/*'));
		if (!prevOk) continue;
		const close = matchingClose(tokens, i);
		if (close !== -1) drop[i] = drop[close] = true;
	}
	return tokens.filter((_, i) => !drop[i]);
}

/** Matches `<script ...> ... </script>` blocks of a Svelte file. */
const SCRIPT_BLOCK = /(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi;

/**
 * Splits a file into comparable tokens. `normalize` false keeps every token. Returns
 * [{ text, line, endLine }]. Non-code files must not be passed here.
 */
export function tokenizeFile(path, text, normalize) {
	const keep = (toks) => (normalize ? normalizeTokens(toks) : toks);
	if (!SVELTE_EXT.test(path)) return keep(tokenize(text));
	const out = [];
	let last = 0;
	let line = 1;
	const markup = (chunk) => {
		const lines = chunk.split('\n');
		lines.forEach((l, idx) => {
			const t = l.replace(/\r$/, '').trimEnd();
			if (t.trim() !== '') out.push({ text: t, line: line + idx, endLine: line + idx });
		});
		line += lines.length - 1;
	};
	for (const m of text.matchAll(SCRIPT_BLOCK)) {
		const [whole, open, body, close] = m;
		markup(text.slice(last, m.index) + open);
		const bodyStartLine = line;
		const toks = tokenize(body, bodyStartLine);
		out.push(...keep(toks));
		line += body.split('\n').length - 1;
		markup(close);
		last = m.index + whole.length;
	}
	markup(text.slice(last));
	return out;
}

/** Whether a path is normalised as code (.ts/.js/... and .svelte). */
export function isCodeFile(path) {
	return CODE_EXT.test(path) || SVELTE_EXT.test(path);
}

/** Whether two code files are equal after normalisation. */
export function equalNormalized(path, textA, textB) {
	const a = tokenizeFile(path, textA, true);
	const b = tokenizeFile(path, textB, true);
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i].text !== b[i].text) return false;
	return true;
}

/** Changed-line counts after normalisation: distinct lines holding an unmatched token, per side. */
export function diffNormalized(path, textA, textB, maxEdit = MAX_EDIT) {
	const a = tokenizeFile(path, textA, true);
	const b = tokenizeFile(path, textB, true);
	const { unmatchedA, unmatchedB, approx } = unmatched(
		a.map((t) => t.text),
		b.map((t) => t.text),
		maxEdit
	);
	const linesOf = (toks, set) => {
		const lines = new Set();
		for (const i of set) for (let l = toks[i].line; l <= toks[i].endLine; l++) lines.add(l);
		return lines.size;
	};
	return { added: linesOf(b, unmatchedB), removed: linesOf(a, unmatchedA), approx };
}

// ---------------------------------------------------------------------------------------------
// Classification

/** True when the buffer looks binary (a NUL byte in the first 8000 bytes). */
export function isBinary(buf) {
	return buf.subarray(0, 8000).includes(0);
}

/**
 * Classifies one path. `a` / `b` are Buffers (or null when absent on that side).
 * Returns { class, raw?, norm?, binary? } with class in identical | mechanical | different |
 * only-here | only-there.
 */
export function classifyFile(path, a, b) {
	if (!a && !b) throw new Error(`classifyFile(${path}): file on neither side`);
	if (!b) return { class: 'only-here' };
	if (!a) return { class: 'only-there' };
	if (a.equals(b)) return { class: 'identical' };
	if (isBinary(a) || isBinary(b)) return { class: 'different', binary: true };
	const textA = a.toString('utf8');
	const textB = b.toString('utf8');
	const raw = diffLines(textA, textB);
	if (!isCodeFile(path)) return { class: 'different', raw, norm: { ...raw } };
	if (equalNormalized(path, textA, textB)) {
		return { class: 'mechanical', raw, norm: { added: 0, removed: 0, approx: false } };
	}
	return { class: 'different', raw, norm: diffNormalized(path, textA, textB) };
}

/**
 * Finds the intended-differences entry for a file: the first entry whose glob matches and whose
 * side fits the file (here: only here; there: only there; both: in both trees). Identical and
 * mechanical files have none. Returns the entry index or -1.
 */
export function intendedIndex(entries, path, cls) {
	const want = { 'only-here': 'here', 'only-there': 'there', different: 'both' }[cls];
	if (!want) return -1;
	return entries.findIndex((e) => e.side === want && globMatch(e.pattern, path));
}

// ---------------------------------------------------------------------------------------------
// Tree walking and the report

/** Lists files below `root/<sub>` as forward-slash paths relative to `root`. */
export async function listFiles(root, subs = COMPARED_ROOTS) {
	const out = [];
	async function walk(rel) {
		let entries;
		try {
			entries = await readdir(join(root, rel), { withFileTypes: true });
		} catch (e) {
			if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return;
			throw e;
		}
		for (const ent of entries) {
			if (ent.name === 'node_modules' || ent.name === '.DS_Store') continue;
			const r = `${rel}/${ent.name}`;
			if (ent.isDirectory()) await walk(r);
			else if (ent.isFile()) out.push(r);
		}
	}
	for (const s of subs) await walk(s);
	return out.sort();
}

async function readOrNull(root, rel) {
	try {
		return await readFile(join(root, rel));
	} catch (e) {
		if (e.code === 'ENOENT') return null;
		throw e;
	}
}

export function validateIntended(raw) {
	if (!Array.isArray(raw)) throw new Error('intended list: expected a JSON array');
	return raw.map((e, i) => {
		if (!e || typeof e.pattern !== 'string' || !e.pattern)
			throw new Error(`intended list entry ${i}: "pattern" must be a non-empty string`);
		if (!['here', 'there', 'both'].includes(e.side))
			throw new Error(`intended list entry ${i}: "side" must be here, there or both`);
		if (typeof e.reason !== 'string' || !e.reason)
			throw new Error(`intended list entry ${i}: "reason" must be a non-empty string`);
		if (typeof e.confirm !== 'boolean')
			throw new Error(`intended list entry ${i}: "confirm" must be true or false`);
		return { pattern: e.pattern, side: e.side, reason: e.reason, confirm: e.confirm };
	});
}

/**
 * Compares two checkouts. Returns { files, areas, total, byRoot, intended } where `files` is
 * [{ path, area, class, intended (index or null), raw, norm, binary }].
 */
export async function compareTrees(here, other, intendedEntries = []) {
	const [listHere, listOther] = await Promise.all([listFiles(here), listFiles(other)]);
	const paths = [...new Set([...listHere, ...listOther])].sort();
	const inHere = new Set(listHere);
	const inOther = new Set(listOther);
	const files = [];
	const matchCount = intendedEntries.map(() => 0);
	for (const path of paths) {
		const [a, b] = await Promise.all([
			inHere.has(path) ? readOrNull(here, path) : null,
			inOther.has(path) ? readOrNull(other, path) : null
		]);
		const res = classifyFile(path, a, b);
		const idx = intendedIndex(intendedEntries, path, res.class);
		if (idx !== -1) matchCount[idx]++;
		files.push({
			path,
			area: areaOf(path),
			class: res.class,
			intended: idx === -1 ? null : idx,
			...(res.binary ? { binary: true } : {}),
			...(res.raw ? { raw: res.raw, norm: res.norm } : {})
		});
	}
	// Pattern coverage counts every file in any class a pattern matches (for the unmatched warning).
	const patternHits = intendedEntries.map((e) => {
		let n = 0;
		for (const p of paths) if (globMatch(e.pattern, p)) n++;
		return n;
	});
	return {
		files,
		intended: intendedEntries.map((e, i) => ({
			...e,
			matchedFiles: matchCount[i],
			pathsMatchingGlob: patternHits[i]
		})),
		...summarize(files)
	};
}

function emptyCounts() {
	return {
		files: 0,
		identical: 0,
		mechanical: 0,
		different: 0,
		onlyHere: 0,
		onlyThere: 0,
		intended: 0,
		intendedDifferent: 0,
		intendedOnlyHere: 0,
		intendedOnlyThere: 0,
		rawAdded: 0,
		rawRemoved: 0,
		normAdded: 0,
		normRemoved: 0,
		intendedRawLines: 0,
		mechanicalRawLines: 0,
		inBoth: 0
	};
}

function addFile(c, f) {
	c.files++;
	if (f.class !== 'only-here' && f.class !== 'only-there') c.inBoth++;
	const intended = f.intended !== null;
	switch (f.class) {
		case 'identical':
			c.identical++;
			break;
		case 'mechanical':
			c.mechanical++;
			c.mechanicalRawLines += (f.raw?.added ?? 0) + (f.raw?.removed ?? 0);
			break;
		case 'different':
			if (intended) {
				c.intended++;
				c.intendedDifferent++;
				c.intendedRawLines += (f.raw?.added ?? 0) + (f.raw?.removed ?? 0);
			} else {
				c.different++;
				c.rawAdded += f.raw?.added ?? 0;
				c.rawRemoved += f.raw?.removed ?? 0;
				c.normAdded += f.norm?.added ?? 0;
				c.normRemoved += f.norm?.removed ?? 0;
			}
			break;
		case 'only-here':
			if (intended) {
				c.intended++;
				c.intendedOnlyHere++;
			} else c.onlyHere++;
			break;
		case 'only-there':
			if (intended) {
				c.intended++;
				c.intendedOnlyThere++;
			} else c.onlyThere++;
			break;
	}
}

/** Aggregates files per area, per root (src / e2e) and overall. */
export function summarize(files) {
	const areas = new Map();
	const byRoot = { src: emptyCounts(), e2e: emptyCounts() };
	const total = emptyCounts();
	for (const f of files) {
		if (!areas.has(f.area)) areas.set(f.area, emptyCounts());
		addFile(areas.get(f.area), f);
		addFile(byRoot[f.path.startsWith('e2e/') ? 'e2e' : 'src'], f);
		addFile(total, f);
	}
	const ordered = [...areas.keys()].sort((x, y) => {
		const [rx, sx] = areaRank(x);
		const [ry, sy] = areaRank(y);
		return rx - ry || sx.localeCompare(sy);
	});
	return {
		areas: ordered.map((name) => ({ area: name, ...areas.get(name) })),
		byRoot,
		total
	};
}

// ---------------------------------------------------------------------------------------------
// Text output

function pad(s, n, right = false) {
	s = String(s);
	return right ? s.padEnd(n) : s.padStart(n);
}

function table(rows, header) {
	const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
	const fmt = (r) => r.map((c, i) => pad(c, widths[i], i === 0)).join('  ');
	const rule = widths.map((w) => '-'.repeat(w)).join('  ');
	return [fmt(header), rule, ...rows.map(fmt)].join('\n');
}

function countsRow(label, c) {
	return [
		label,
		c.files,
		c.identical,
		c.mechanical,
		c.different,
		c.onlyHere,
		c.onlyThere,
		c.intended,
		`${c.rawAdded + c.rawRemoved}/${c.normAdded + c.normRemoved}`,
		c.intendedRawLines
	];
}

const HEADER = [
	'Area',
	'Files',
	'Ident.',
	'Mech.',
	'Diff.',
	'Only here',
	'Only there',
	'Intended',
	'Lines raw/norm',
	'Intended lines'
];

/** Renders the text report. */
export function renderText(report, { top = 10, listFiles: all = false } = {}) {
	const out = [];
	out.push('Edition drift: this checkout (here) vs the other edition (there)');
	out.push('');
	out.push(
		'Diff. = different and unexplained, Only here / Only there = unexplained, Intended = different or one-sided files matched by the intended list. Lines raw/norm = changed lines of the unexplained different files, as they are / after sync-async normalisation. Intended lines = raw changed lines of intended different files.'
	);
	out.push('');
	const rows = report.areas.map((a) => countsRow(a.area, a));
	rows.push(countsRow('src (all)', report.byRoot.src));
	rows.push(countsRow('e2e (all)', report.byRoot.e2e));
	rows.push(countsRow('TOTAL', report.total));
	out.push(table(rows, HEADER));
	out.push('');
	const s = report.byRoot.src;
	const t = report.total;
	const sBoth = s.inBoth;
	out.push(
		`src: ${sBoth} files in both trees: ${s.identical} identical, ${sBoth - s.identical} differ ` +
			`(${s.mechanical} mechanical only, ${s.different + s.intendedDifferent} other).`
	);
	out.push(
		`Mechanical-only files hold ${t.mechanicalRawLines} raw changed lines that normalise away.`
	);
	const unexplained = t.different + t.onlyHere + t.onlyThere;
	out.push(
		`Unexplained: ${unexplained} files (${t.different} different, ${t.onlyHere} only here, ${t.onlyThere} only there); intended: ${t.intended}.`
	);
	out.push('');

	for (const a of report.areas) {
		const diffs = report.files
			.filter((f) => f.area === a.area && f.class === 'different' && f.intended === null)
			.map((f) => ({
				path: f.path,
				raw: f.raw ? f.raw.added + f.raw.removed : null,
				norm: f.norm ? f.norm.added + f.norm.removed : null,
				f
			}))
			.sort((x, y) => (y.norm ?? 0) - (x.norm ?? 0) || (y.raw ?? 0) - (x.raw ?? 0))
			.slice(0, top);
		if (!diffs.length) continue;
		out.push(`${a.area}: largest unexplained different files (by lines after normalisation)`);
		for (const d of diffs) {
			const detail = d.f.binary
				? 'binary'
				: `+${d.f.raw.added}/-${d.f.raw.removed} raw, +${d.f.norm.added}/-${d.f.norm.removed} norm${d.f.raw.approx || d.f.norm.approx ? ' (approx.)' : ''}`;
			out.push(`  ${d.path}  ${detail}`);
		}
		out.push('');
	}

	if (all) {
		out.push('All files');
		const label = { 'only-here': 'only here', 'only-there': 'only there' };
		for (const f of report.files) {
			const cls = label[f.class] ?? f.class;
			const why = f.intended !== null ? ` [intended #${f.intended + 1}]` : '';
			const lines = f.raw
				? `  +${f.raw.added}/-${f.raw.removed} raw, +${f.norm.added}/-${f.norm.removed} norm`
				: '';
			out.push(`  ${cls.padEnd(10)} ${f.path}${lines}${why}`);
		}
		out.push('');
	}

	out.push('Intended differences (scripts/edition-drift.intended.json)');
	report.intended.forEach((e, i) => {
		const flag = e.confirm ? ' [TO CONFIRM]' : '';
		out.push(
			`  #${i + 1} ${e.side.padEnd(5)} ${e.pattern}  (${e.matchedFiles} files)${flag}\n       ${e.reason}`
		);
	});
	const dead = report.intended.map((e, i) => [e, i]).filter(([e]) => e.pathsMatchingGlob === 0);
	if (dead.length) {
		out.push('');
		for (const [e, i] of dead)
			out.push(`WARNING: intended pattern #${i + 1} matched no file: ${e.pattern}`);
	}
	return out.join('\n') + '\n';
}

// ---------------------------------------------------------------------------------------------
// CLI

const HELP = `Usage: node scripts/edition-drift.mjs --other <checkout of the other edition> [options]

Compares src/** and e2e/** of this repository with another checkout and reports, per file,
identical / mechanical (sync-async only) / different / only here / only there, with changed
line counts, grouped by area. See the header of scripts/edition-drift.mjs for the rules.

Options:
  --other <path>   checkout of the other edition (required; must contain src/)
  --here <path>    checkout to compare (default: the repository this script lives in)
  --json           print JSON (full per-file data) instead of the text report
  --out <file>     also write the output (text or JSON) to <file>
  --top N          largest unexplained different files per area in the text report (default 10)
  --files          list every file in the text report
  --intended <f>   intended-differences file (default: scripts/edition-drift.intended.json)
  --help           this text
`;

/** Parses argv; returns { options } or { error }. */
export function parseArgs(argv) {
	const opts = { json: false, files: false, top: 10 };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		const value = () => {
			const v = argv[++i];
			if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value`);
			return v;
		};
		try {
			if (a === '--help' || a === '-h') opts.help = true;
			else if (a === '--json') opts.json = true;
			else if (a === '--files') opts.files = true;
			else if (a === '--other') opts.other = value();
			else if (a === '--here') opts.here = value();
			else if (a === '--out') opts.out = value();
			else if (a === '--intended') opts.intended = value();
			else if (a === '--top') {
				const n = Number(value());
				if (!Number.isInteger(n) || n < 0) throw new Error('--top needs a non-negative integer');
				opts.top = n;
			} else throw new Error(`unknown option ${a}`);
		} catch (e) {
			return { error: e.message };
		}
	}
	return { options: opts };
}

async function isCheckout(dir) {
	try {
		return (await stat(join(dir, 'src'))).isDirectory();
	} catch {
		return false;
	}
}

export async function main(
	argv,
	io = { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) }
) {
	const { options, error } = parseArgs(argv);
	if (error) {
		io.err(`edition-drift: ${error}\n\n${HELP}`);
		return 2;
	}
	if (options.help) {
		io.out(HELP);
		return 0;
	}
	const scriptRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
	const here = resolve(options.here ?? scriptRoot);
	if (!options.other) {
		io.err(`edition-drift: --other <checkout of the other edition> is required\n\n${HELP}`);
		return 2;
	}
	const other = resolve(options.other);
	for (const [name, dir] of [
		['--here', here],
		['--other', other]
	]) {
		if (!(await isCheckout(dir))) {
			io.err(`edition-drift: ${name} is not a checkout (no src/ directory): ${dir}\n`);
			return 2;
		}
	}
	let intended;
	try {
		const file = options.intended
			? resolve(options.intended)
			: join(scriptRoot, 'scripts', 'edition-drift.intended.json');
		intended = validateIntended(JSON.parse(await readFile(file, 'utf8')));
	} catch (e) {
		io.err(`edition-drift: cannot read the intended-differences list: ${e.message}\n`);
		return 2;
	}
	const report = await compareTrees(here, other, intended);
	const text = options.json
		? JSON.stringify(report, null, 2) + '\n'
		: renderText(report, { top: options.top, listFiles: options.files });
	if (options.out) await writeFile(resolve(options.out), text);
	io.out(text);
	return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	process.exitCode = await main(process.argv.slice(2));
}
