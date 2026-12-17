#!/usr/bin/env node
// Coordinator / facilitator guard for Claude Code sessions on one machine.
//
// One main session may claim the coordinator role; every other session is then a
// facilitator and cannot merge pull requests, call the test-copy deployer hooks, reach
// Unraid over SSH, read the deployer token or edit HANDOFF/STATUS/CHANGELOG. With no
// claim, everything is allowed (a session working alone). See CLAUDE.md, "Several
// sessions: one coordinator, facilitators per task".
//
// State: <main repository root>/.claude/coordinator.local.json (untracked), shared by every
// worktree: { "sessionId": "...", "thread": "<T3 thread title>", "since": "<ISO time>" }.
//
// Usage (CLI, from a Claude Code session; the PreToolUse hook records the claim, because a
// shell command cannot know its session id):
//   node .claude/hooks/coordinator.mjs claim "<thread title>" [--force]
//   node .claude/hooks/coordinator.mjs release [--force]
//   node .claude/hooks/coordinator.mjs status
// Hook entry points (.claude/settings.json):
//   node .claude/hooks/coordinator.mjs hook pre-tool-use
//   node .claude/hooks/coordinator.mjs hook session-start
//
// No dependencies; Node 22. Fails open on internal errors, except a malformed state file,
// which blocks coordinator-only actions until it is fixed or released with --force.
//
// This is a guardrail against accidents by cooperating sessions, not a security boundary:
// deliberate obfuscation (variables or `$`-expansions that build the command at run time,
// writing through an interpreter, `cd` into docs/dev first) is out of scope.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const STATE_NAME = 'coordinator.local.json';
const SCRIPT_NAME = 'coordinator.mjs';
const DEPLOYER_HOOK_RE = /\/hooks\/(?:deploy-test|rehearse-test|backup-test|status|logs-test)\b/;
// macOS and Windows file systems are case-insensitive by default: `status.md` is STATUS.md.
const CASE_INSENSITIVE = process.platform === 'darwin' || process.platform === 'win32';
const COORDINATOR_DOC_RE = new RegExp(
	'(?:^|/)docs/dev/(?:HANDOFF|STATUS|CHANGELOG)\\.md$',
	CASE_INSENSITIVE ? 'i' : ''
);
const WRAPPERS = new Set([
	'sudo',
	'env',
	'command',
	'builtin',
	'exec',
	'time',
	'nohup',
	'nice',
	'timeout',
	'xargs',
	'caffeinate',
	'stdbuf',
	'ionice',
	'setsid'
]);
const SSH_LIKE = new Set(['ssh', 'scp', 'sftp', 'rsync', 'mosh', 'autossh']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash']);

// ---------------------------------------------------------------- state file

/** Path of the shared state file, resolved from the main repository root. */
export function statePath(cwd = process.cwd()) {
	if (process.env.TMT_COORDINATOR_STATE) return process.env.TMT_COORDINATOR_STATE;
	let root;
	try {
		const common = execFileSync('git', ['rev-parse', '--git-common-dir'], {
			cwd,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
		root = path.dirname(path.resolve(cwd, common));
	} catch {
		root = process.env.CLAUDE_PROJECT_DIR || cwd;
	}
	return path.join(root, '.claude', STATE_NAME);
}

/**
 * Reads the state file.
 * @returns {{ kind: 'none' } | { kind: 'ok', state: { sessionId: string, thread: string, since: string } } | { kind: 'malformed', error: string }}
 */
export function readState(file) {
	let text;
	try {
		text = fs.readFileSync(file, 'utf8');
	} catch (err) {
		if (err && err.code === 'ENOENT') return { kind: 'none' };
		return { kind: 'malformed', error: `cannot read: ${err && err.code}` };
	}
	try {
		const state = JSON.parse(text);
		if (
			!state ||
			typeof state !== 'object' ||
			typeof state.sessionId !== 'string' ||
			!state.sessionId ||
			typeof state.thread !== 'string'
		) {
			return { kind: 'malformed', error: 'missing sessionId or thread' };
		}
		return { kind: 'ok', state };
	} catch {
		return { kind: 'malformed', error: 'not valid JSON' };
	}
}

function writeState(file, state) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const tmp = `${file}.${process.pid}.tmp`;
	fs.writeFileSync(tmp, JSON.stringify(state, null, '\t') + '\n');
	fs.renameSync(tmp, file);
}

// ---------------------------------------------------------------- command parsing

// Redirection operators, longest first. Quoted or escaped `>` never reaches this.
const REDIR_RE = /^(?:&>>|&>|>>|>\||>&|>|<<<|<<-?|<>|<&|<)/;
const WRITE_OPS = new Set(['>', '>>', '>|', '&>', '&>>', '<>', '>&']);

/**
 * Splits a shell command into simple-command segments (arrays of words; each array also
 * has `.redirs`, a list of `{ op, target }` for `>`, `>>`, `>|`, `&>`, `<`, `<<` … so a
 * redirection target is never mistaken for an argument). Handles quotes,
 * backslashes, `&&`, `||`, `;`, `|`, `&`, newlines and parentheses. The bodies of `$(...)`
 * and backticks (also inside double quotes) and the script of `sh -c "..."` / `eval` are
 * parsed too and added as extra segments. Not a full shell parser: good enough to find
 * the command a segment runs.
 */
export function parseSegments(command, depth = 0) {
	const segments = [];
	const nested = [];
	let words = [];
	let redirs = [];
	let pending = null; // a redirection operator waiting for its target word
	let word = '';
	let inWord = false;
	const endWord = () => {
		if (inWord) {
			if (pending) redirs.push({ op: pending, target: word });
			else words.push(word);
			pending = null;
		}
		word = '';
		inWord = false;
	};
	const endSegment = () => {
		endWord();
		pending = null;
		// A segment with only redirections (`> file`) still counts: it truncates the file.
		if (words.length || redirs.length) {
			words.redirs = redirs;
			segments.push(words);
		}
		words = [];
		redirs = [];
	};
	// Returns the index just past the `)` matching the `$(` that opens at i.
	const readSubst = (i) => {
		let level = 1;
		let j = i;
		let quote = null;
		while (j < command.length && level > 0) {
			const ch = command[j];
			if (quote) {
				if (ch === '\\' && quote === '"') j++;
				else if (ch === quote) quote = null;
			} else if (ch === '\\') j++;
			else if (ch === "'" || ch === '"') quote = ch;
			else if (ch === '(') level++;
			else if (ch === ')') level--;
			j++;
		}
		return j;
	};

	let i = 0;
	while (i < command.length) {
		const ch = command[i];
		if (ch === '\\') {
			if (command[i + 1] === '\n') {
				i += 2;
				continue;
			}
			word += command[i + 1] ?? '';
			inWord = true;
			i += 2;
			continue;
		}
		if (ch === "'") {
			const end = command.indexOf("'", i + 1);
			const stop = end === -1 ? command.length : end;
			word += command.slice(i + 1, stop);
			inWord = true;
			i = stop + 1;
			continue;
		}
		if (ch === '"') {
			inWord = true;
			i++;
			while (i < command.length && command[i] !== '"') {
				if (command[i] === '\\' && i + 1 < command.length) {
					word += command[i + 1];
					i += 2;
				} else if (command[i] === '$' && command[i + 1] === '(') {
					const end = readSubst(i + 2);
					nested.push(command.slice(i + 2, end - 1));
					word += command.slice(i, end);
					i = end;
				} else if (command[i] === '`') {
					const end = command.indexOf('`', i + 1);
					const stop = end === -1 ? command.length : end;
					nested.push(command.slice(i + 1, stop));
					word += command.slice(i, stop + 1);
					i = stop + 1;
				} else {
					word += command[i];
					i++;
				}
			}
			i++;
			continue;
		}
		if (ch === '$' && command[i + 1] === '(') {
			const end = readSubst(i + 2);
			nested.push(command.slice(i + 2, end - 1));
			word += command.slice(i, end);
			inWord = true;
			i = end;
			continue;
		}
		if (ch === '`') {
			const end = command.indexOf('`', i + 1);
			const stop = end === -1 ? command.length : end;
			nested.push(command.slice(i + 1, stop));
			word += command.slice(i, stop + 1);
			inWord = true;
			i = stop + 1;
			continue;
		}
		if (ch === '>' || ch === '<' || (ch === '&' && command[i + 1] === '>')) {
			const op = REDIR_RE.exec(command.slice(i, i + 4))[0];
			// `2>f`: a purely numeric word right before the operator is the fd, not an argument.
			if (inWord && !word.startsWith('&') && /^\d+$/.test(word)) {
				word = '';
				inWord = false;
			} else endWord();
			pending = op;
			i += op.length;
			continue;
		}
		if (ch === ';' || ch === '&' || ch === '|' || ch === '\n' || ch === '(' || ch === ')') {
			endSegment();
			i++;
			continue;
		}
		if (ch === ' ' || ch === '\t' || ch === '\r') {
			endWord();
			i++;
			continue;
		}
		word += ch;
		inWord = true;
		i++;
	}
	endSegment();

	if (depth < 4) {
		for (const body of nested) segments.push(...parseSegments(body, depth + 1));
		for (const seg of segments.slice()) {
			for (const { cmd, args } of commandsOf(seg)) {
				if (SHELLS.has(cmd)) {
					const c = args.findIndex((a) => /^-[a-z]*c[a-z]*$/.test(a));
					if (c !== -1 && args[c + 1]) segments.push(...parseSegments(args[c + 1], depth + 1));
				} else if (cmd === 'eval' && args.length) {
					segments.push(...parseSegments(args.join(' '), depth + 1));
				}
			}
			for (const body of envSplitStrings(seg)) segments.push(...parseSegments(body, depth + 1));
		}
	}
	return segments;
}

// Words that may stand before a command in a compound statement (`then gh pr merge 1`).
const RESERVED = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', '{', '(']);
// Flags of the wrappers above: `value` flags take a separate value (which must not be read as
// the command), `plain` flags take none. Short flags may carry the value attached (`-n5`) and
// long ones after `=`. A flag listed in neither is "unrecognised" (see commandsOf).
const flags = (value, plain = []) => ({ value: new Set(value), plain: new Set(plain) });
const WRAPPER_FLAGS = {
	timeout: flags(
		['-s', '-k', '--signal', '--kill-after'],
		['-f', '-p', '-v', '--foreground', '--preserve-status', '--verbose']
	),
	nice: flags(['-n', '--adjustment']),
	sudo: flags(
		[
			'-u',
			'-g',
			'-h',
			'-p',
			'-C',
			'-D',
			'-R',
			'-r',
			'-t',
			'-T',
			'-U',
			'--user',
			'--group',
			'--host',
			'--prompt',
			'--close-from',
			'--chdir',
			'--chroot',
			'--role',
			'--type',
			'--command-timeout',
			'--other-user'
		],
		[
			'-n',
			'-E',
			'-H',
			'-S',
			'-b',
			'-i',
			'-s',
			'-k',
			'-K',
			'-v',
			'-l',
			'-e',
			'-A',
			'-B',
			'-P',
			'-V',
			'--non-interactive',
			'--preserve-env',
			'--login',
			'--shell',
			'--background',
			'--stdin',
			'--askpass',
			'--reset-timestamp',
			'--set-home',
			'--bell',
			'--preserve-groups'
		]
	),
	env: flags(
		['-u', '-C', '-S', '-P', '--unset', '--chdir', '--split-string'],
		['-i', '-0', '-v', '--ignore-environment', '--null', '--debug']
	),
	xargs: flags(
		[
			'-n',
			'-I',
			'-P',
			'-L',
			'-s',
			'-E',
			'-d',
			'-a',
			'-J',
			'-R',
			'-S',
			'--max-args',
			'--max-procs',
			'--max-chars',
			'--delimiter',
			'--arg-file',
			'--process-slot-var',
			'--max-replace-chars'
		],
		[
			'-0',
			'-p',
			'-r',
			'-t',
			'-x',
			'-o',
			'--null',
			'--no-run-if-empty',
			'--verbose',
			'--exit',
			'--replace',
			'--max-lines',
			'--eof'
		]
	),
	caffeinate: flags(['-t', '-w'], ['-d', '-i', '-m', '-s', '-u']),
	exec: flags(['-a'], ['-c', '-l']),
	stdbuf: flags(['-i', '-o', '-e', '--input', '--output', '--error']),
	ionice: flags(
		['-c', '-n', '-p', '-P', '-u', '--class', '--classdata', '--pid', '--pgid', '--uid'],
		['-t', '--ignore']
	),
	time: flags(
		['-f', '-o', '--format', '--output'],
		['-p', '-a', '-v', '--portability', '--append', '--verbose']
	),
	command: flags([], ['-p', '-v', '-V']),
	nohup: flags([]),
	setsid: flags([], ['-c', '-f', '-w', '--ctty', '--fork', '--wait']),
	builtin: flags([])
};
const ENV_ASSIGN_RE = /^[A-Za-z_][A-Za-z0-9_]*=/;

function recognisedFlag(spec, f) {
	if (spec.value.has(f) || spec.plain.has(f)) return true;
	if (f.startsWith('--')) return f.includes('=') && spec.value.has(f.slice(0, f.indexOf('=')));
	if (/^-[A-Za-z]/.test(f) && f.length > 2) {
		if (spec.value.has(f.slice(0, 2))) return true; // `-n5`
		return [...f.slice(1)].every((c) => spec.plain.has(`-${c}`)); // `-nE`
	}
	return false;
}

/**
 * Every command a segment may run, the likeliest first: the one found by skipping reserved
 * words, env assignments and wrappers (with the values of their value-taking flags), then,
 * failing closed, each word after a flag this hook does not recognise on a wrapper, as a
 * possible command start (the flag may take a value we did not skip).
 * @returns {{ cmd: string, args: string[], start: number }[]}
 */
export function commandsOf(words, from = 0) {
	const alternates = [];
	let i = from;
	while (i < words.length) {
		const w = words[i];
		if (ENV_ASSIGN_RE.test(w) || RESERVED.has(w)) {
			i++;
			continue;
		}
		const base = path.basename(w);
		if (WRAPPERS.has(base)) {
			const spec = WRAPPER_FLAGS[base] || flags([]);
			let unknownAt = -1;
			i++;
			while (i < words.length && (words[i].startsWith('-') || ENV_ASSIGN_RE.test(words[i]))) {
				const f = words[i];
				if (ENV_ASSIGN_RE.test(f)) i++;
				else if (spec.value.has(f)) i += 2;
				else {
					if (unknownAt === -1 && !recognisedFlag(spec, f)) unknownAt = i;
					i++;
				}
			}
			if (base === 'timeout' && i < words.length && /^\d/.test(words[i])) i++;
			if (unknownAt !== -1)
				for (let j = unknownAt + 1; j < words.length; j++) {
					const alt = commandsOf(words, j)[0];
					if (alt.cmd) alternates.push(alt);
				}
			continue;
		}
		return [
			{ cmd: base, args: words.slice(i + 1), start: i },
			...alternates.filter((alt) => alt.start !== i)
		];
	}
	return [{ cmd: '', args: [], start: 0 }, ...alternates];
}

/** The command a segment runs (basename, wrappers, reserved words and env assignments skipped), its args, and the index where it starts. */
export function commandOf(words) {
	return commandsOf(words)[0];
}

const ENV_BOOLEAN_CLUSTER_RE = /^-[i0v]*S/;

/**
 * The scripts `env` would split and run: the value of `-S` (also inside a cluster of boolean
 * flags such as `-iS`), of `--split-string` or an unambiguous abbreviation of it; and, failing
 * closed, any word that holds whitespace after an `env` flag this hook does not know (also the
 * value after `=`), since that flag may be one that takes a script.
 */
function envSplitStrings(words) {
	const out = [];
	const spec = WRAPPER_FLAGS.env;
	for (let k = 0; k < words.length; k++) {
		if (path.basename(words[k]) !== 'env') continue;
		let unknown = false;
		for (let j = k + 1; j < words.length; j++) {
			const f = words[j];
			if (ENV_ASSIGN_RE.test(f)) {
				if (unknown && /\s/.test(f)) out.push(f.slice(f.indexOf('=') + 1));
				continue;
			}
			if (!f.startsWith('-')) {
				if (unknown && /\s/.test(f)) out.push(f);
				if (!unknown) break;
				continue;
			}
			const long = f.startsWith('--') ? f.slice(2).split('=')[0] : null;
			if (long && long.length > 1 && 'split-string'.startsWith(long)) {
				if (f.includes('=')) out.push(f.slice(f.indexOf('=') + 1));
				else if (words[j + 1] !== undefined) {
					out.push(words[j + 1]);
					j++;
				}
			} else if (ENV_BOOLEAN_CLUSTER_RE.test(f)) {
				const rest = f.slice(f.indexOf('S') + 1);
				if (rest) out.push(rest);
				else if (words[j + 1] !== undefined) {
					out.push(words[j + 1]);
					j++;
				}
			} else if (spec.value.has(f)) j++;
			else if (!recognisedFlag(spec, f)) {
				unknown = true;
				if (/\s/.test(f)) out.push(f.includes('=') ? f.slice(f.indexOf('=') + 1) : f);
			}
		}
	}
	return out;
}

// gh flags that take a separate value (anywhere: gh accepts `-R x` before or after `pr`).
const GH_VALUE_FLAGS = new Set(['-R', '--repo', '--hostname']);
const HTTP_CLIENTS = new Set(['curl', 'wget', 'http', 'https', 'xh', 'xhs']);
const MERGE_API_RE = /pulls\/[^/\s]+\/merge\b|mergePullRequest/;

/** gh's subcommand words, with flags and the values of value-taking flags skipped. */
function ghPositionals(args) {
	const pos = [];
	for (let i = 0; i < args.length; i++) {
		const a = args[i];
		if (GH_VALUE_FLAGS.has(a)) i++;
		else if (!a.startsWith('-')) pos.push(a);
	}
	return pos;
}

function isPrMerge(cmd, args) {
	if (cmd === 'gh') {
		const pos = ghPositionals(args);
		if (pos[0] === 'pr' && pos[1] === 'merge') return true;
		if (pos[0] === 'api') return args.some((a) => MERGE_API_RE.test(a));
		return false;
	}
	if (HTTP_CLIENTS.has(cmd)) return args.some((a) => MERGE_API_RE.test(a));
	return false;
}

const normalizePath = (p) => String(p).replace(/\\/g, '/');
const realOrSelf = (p) => {
	try {
		return fs.realpathSync(p);
	} catch {
		return p;
	}
};

/** The project root this copy of the hook belongs to (`.claude/hooks/` is two levels down). */
export const defaultRoot = () =>
	path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * True when `p` (as typed, relative to ctx.cwd) names HANDOFF, STATUS or CHANGELOG under
 * docs/dev. The path is made absolute and normalised (`..`, `.`), and the symlinks of its
 * parent folder (and of the file itself, when it exists) are resolved. Inside the project
 * root the match is on the root-relative path; outside it (another checkout, a worktree)
 * on the absolute path, where the pattern matches as a suffix.
 */
export function isCoordinatorDoc(p, ctx = {}) {
	const cwd = ctx.cwd || process.cwd();
	const abs = path.resolve(cwd, normalizePath(p));
	// Every hop counts: as typed, parent folder resolved, fully resolved, and each step the
	// walk over dangling links took.
	const trail = [];
	const parentReal = path.join(resolveLinks(path.dirname(abs)), path.basename(abs));
	const forms = [abs, parentReal, resolveLinks(abs, 0, trail), ...trail];
	const root = ctx.root || defaultRoot();
	const roots = [root, realOrSelf(root)];
	// Each form is tested as an absolute path and, inside the root, as a root-relative one, so
	// no spelling escapes whichever form the pattern expects.
	return forms.some((f) => {
		const candidates = [normalizePath(f)];
		for (const r of roots) {
			const rel = path.relative(r, f);
			if (rel && !rel.startsWith('..') && !path.isAbsolute(rel))
				candidates.push(normalizePath(rel));
		}
		return candidates.some((c) => COORDINATOR_DOC_RE.test(c));
	});
}

/**
 * `p` with every symlink resolved, also when the path does not exist: the deepest existing
 * ancestor is resolved and the remaining components are appended; a dangling symlink is
 * followed through readlink (at most 8 links, against loops).
 */
function resolveLinks(p, links = 0, trail = []) {
	try {
		return fs.realpathSync(p);
	} catch {
		// Fall through: some part of the path does not exist.
	}
	const parent = path.dirname(p);
	if (parent === p) return p;
	const resolvedParent = resolveLinks(parent, links, trail);
	const full = path.join(resolvedParent, path.basename(p));
	trail.push(full);
	if (links >= 8) return full;
	try {
		if (fs.lstatSync(full).isSymbolicLink()) {
			const next = path.resolve(resolvedParent, fs.readlinkSync(full));
			trail.push(next);
			return resolveLinks(next, links + 1, trail);
		}
	} catch {
		// Nothing there: the path as resolved so far.
	}
	return full;
}

/** True when a segment writes HANDOFF/STATUS/CHANGELOG via `>`/`>>`/`&>`, tee, sed -i, cp or mv. */
function writesCoordinatorDoc(seg, cmd, args, ctx) {
	const isDoc = (p) => isCoordinatorDoc(p, ctx);
	for (const { op, target } of seg.redirs || []) {
		if (!WRITE_OPS.has(op)) continue;
		if (op === '>&' && /^(?:\d+-?|-)$/.test(target)) continue; // `2>&1`: a descriptor, not a file
		if (isDoc(target)) return true;
	}
	const pos = args.filter((a) => !a.startsWith('-'));
	if (cmd === 'tee') return pos.some(isDoc);
	if (cmd === 'sed') {
		const inPlace = args.some((a) => /^-[A-Za-z]*i/.test(a) || a.startsWith('--in-place'));
		return inPlace && pos.some(isDoc);
	}
	if (cmd === 'cp' || cmd === 'mv') {
		const t = args.findIndex((a) => a === '-t' || a === '--target-directory');
		const tEq = args.find((a) => a.startsWith('--target-directory='));
		const dest = tEq
			? tEq.slice('--target-directory='.length)
			: t !== -1
				? args[t + 1]
				: pos[pos.length - 1];
		const sources = t !== -1 || tEq ? pos.filter((a) => a !== dest) : pos.slice(0, -1);
		if (!dest) return false;
		if (isDoc(dest)) return true;
		// The destination may be a folder: the file lands there under the source's name.
		return sources.some((s) => isDoc(path.posix.join(normalizePath(dest), path.basename(s))));
	}
	return false;
}

function isUnraidSsh(cmd, args) {
	if (!SSH_LIKE.has(cmd)) return false;
	return args.some((a) => /^(?:[^@\s/]+@)?unraid(?::.*)?$/i.test(a));
}

function isTokenRead(cmd, args) {
	if (cmd !== 'security') return false;
	return args.includes('find-generic-password') && args.some((a) => /tmt-deployer/.test(a));
}

/**
 * Finds the first coordinator-only action in a Bash command.
 * @returns {string | null} a short label, or null
 */
export function coordinatorOnlyAction(command, ctx = {}) {
	if (typeof command !== 'string' || !command) return null;
	if (DEPLOYER_HOOK_RE.test(command)) return 'a test-copy deployer hook';
	if (/\bsecurity\b[^\n;&|]*\bfind-generic-password\b[^\n;&|]*tmt-deployer/.test(command))
		return 'reading the deployer token';
	for (const seg of parseSegments(command)) {
		for (const { cmd, args } of commandsOf(seg)) {
			if (isPrMerge(cmd, args)) return 'merging a pull request';
			if (isUnraidSsh(cmd, args)) return 'connecting to Unraid';
			if (isTokenRead(cmd, args)) return 'reading the deployer token';
			if (writesCoordinatorDoc(seg, cmd, args, ctx)) return 'editing HANDOFF/STATUS/CHANGELOG';
		}
	}
	return null;
}

const INVALID_ARGS_REASON =
	'Unexpected arguments: use exactly `node .claude/hooks/coordinator.mjs status`, ' +
	'`release [--force]` or `claim "<T3 thread title>" [--force]`, with no redirection.';

/**
 * Recognises a coordinator command in a Bash command: the script must be node's first
 * non-flag argument, followed by claim, release or status, and the command must be that
 * and nothing else.
 * @returns {{ action: 'claim' | 'release' | 'status', thread: string | null, force: boolean } | { invalid: string } | null}
 *   null when the command is not a coordinator command; `invalid` when it is one with
 *   something extra (chained commands, redirection, unexpected arguments).
 */
export function parseCoordinatorCommand(command) {
	if (typeof command !== 'string' || !command.includes(SCRIPT_NAME)) return null;
	const segments = parseSegments(command);
	for (const seg of segments) {
		const { cmd, args } = commandOf(seg);
		let rest;
		if (cmd === 'node') {
			const s = args.findIndex((a) => !a.startsWith('-'));
			if (s === -1 || path.basename(args[s]) !== SCRIPT_NAME) continue;
			rest = args.slice(s + 1);
		} else if (path.basename(cmd) === SCRIPT_NAME) rest = args;
		else continue;
		const action = rest[0];
		if (action !== 'claim' && action !== 'release' && action !== 'status') continue;
		const extra = rest.slice(1);
		if (segments.length !== 1) return { invalid: COMPOUND_REASON };
		if (seg.redirs && seg.redirs.length) return { invalid: INVALID_ARGS_REASON };
		const forces = extra.filter((a) => a === '--force').length;
		const others = extra.filter((a) => a !== '--force');
		const bad =
			action === 'status'
				? extra.length > 0
				: forces > 1 ||
					(action === 'release'
						? others.length > 0
						: others.length > 1 || others[0]?.startsWith('-'));
		if (bad) return { invalid: INVALID_ARGS_REASON };
		return {
			action,
			thread: action === 'claim' && others.length ? others[0] : null,
			force: forces > 0
		};
	}
	return null;
}

// ---------------------------------------------------------------- hook logic

export const blockReason = (thread) =>
	`A coordinator is active (thread "${thread}"). This session is a facilitator: send your ` +
	`report or request to that thread with t3_thread_send (find it with t3_thread_search), ` +
	`and let it merge, deploy and edit HANDOFF/STATUS.`;

const malformedReason = (file, error) =>
	`The coordinator state file ${file} is malformed (${error}), so coordinator-only actions ` +
	`are blocked. The coordinator fixes it by claiming again with ` +
	`\`node .claude/hooks/coordinator.mjs claim "<thread title>" --force\`, or clears it with ` +
	`\`node .claude/hooks/coordinator.mjs release --force\` (use --force only on the maintainer's word).`;

const COMPOUND_REASON =
	'Run the coordinator command on its own: `node .claude/hooks/coordinator.mjs ' +
	'claim|release|status …` cannot be chained with other commands (&&, ;, |, $(…)).';

const deny = (reason) => ({
	hookSpecificOutput: {
		hookEventName: 'PreToolUse',
		permissionDecision: 'deny',
		permissionDecisionReason: reason
	}
});

/** Handles a `claim` / `release` command; writes or removes the state file. */
function handleCoordinatorCommand(parsed, input, file, now) {
	const current = readState(file);
	const sessionId = input.session_id;
	if (parsed.action === 'status') return null;
	if (typeof sessionId !== 'string' || !sessionId)
		return deny('Cannot record the coordinator claim: the hook input has no session_id.');
	const holderThread = current.kind === 'ok' ? current.state.thread : null;
	const heldByOther = current.kind === 'ok' && current.state.sessionId !== sessionId;

	if (parsed.action === 'claim') {
		if (!parsed.thread || !parsed.thread.trim())
			return deny('Usage: node .claude/hooks/coordinator.mjs claim "<T3 thread title>" [--force]');
		if (current.kind === 'malformed' && !parsed.force)
			return deny(malformedReason(file, current.error));
		if (heldByOther && !parsed.force)
			return deny(
				`Another session is the coordinator (thread "${holderThread}", since ` +
					`${current.state.since}). Only the maintainer can hand the role over: add --force ` +
					`only when the maintainer said so in this session.`
			);
		const since =
			current.kind === 'ok' && !heldByOther && current.state.since
				? current.state.since
				: now.toISOString();
		writeState(file, { sessionId, thread: parsed.thread.trim(), since });
		return null;
	}

	// release
	if (current.kind === 'none') return null;
	if (!parsed.force && (current.kind === 'malformed' || heldByOther))
		return deny(
			current.kind === 'malformed'
				? malformedReason(file, current.error)
				: `Only the coordinator (thread "${holderThread}") can release the role. Use --force ` +
						`only when the maintainer said so in this session.`
		);
	fs.rmSync(file, { force: true });
	return null;
}

/**
 * PreToolUse decision. Returns the JSON object to print, or null for "no decision".
 * @param {{ session_id?: string, tool_name?: string, tool_input?: any, cwd?: string }} input
 */
export function preToolUse(input, { file, now = new Date(), root } = {}) {
	const tool = input.tool_name || '';
	const toolInput = input.tool_input || {};
	// Resolved only when needed: most tool calls never touch git or the state file.
	const stateFile = () => file || statePath(input.cwd || process.cwd());
	const ctx = { cwd: input.cwd || process.cwd(), root: root || defaultRoot() };

	if (tool === 'Bash') {
		const parsed = parseCoordinatorCommand(toolInput.command);
		if (parsed && parsed.invalid) return deny(parsed.invalid);
		// A clean lone coordinator command is handled here, unless it would also trip a guard
		// (for example a redirect into HANDOFF).
		if (parsed && !coordinatorOnlyAction(toolInput.command, ctx))
			return handleCoordinatorCommand(parsed, input, stateFile(), now);
	}

	let label = null;
	if (tool === 'Bash') label = coordinatorOnlyAction(toolInput.command, ctx);
	else if (tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit') {
		if (isCoordinatorDoc(toolInput.file_path || '', ctx))
			label = 'editing HANDOFF/STATUS/CHANGELOG';
	} else if (/merge_pull_request$|pull_request_merge$/.test(tool)) {
		label = 'merging a pull request';
	}
	if (!label) return null;

	const resolved = stateFile();
	const current = readState(resolved);
	if (current.kind === 'none') return null;
	if (current.kind === 'malformed') return deny(malformedReason(resolved, current.error));
	if (current.state.sessionId === input.session_id) return null;
	return deny(blockReason(current.state.thread));
}

/** SessionStart output, or null when there is nothing to say. */
export function sessionStart(input, { file } = {}) {
	const stateFile = file || statePath(input.cwd || process.cwd());
	const current = readState(stateFile);
	let text = null;
	if (current.kind === 'malformed') {
		text =
			`The coordinator state file is malformed (${current.error}); coordinator-only actions ` +
			`(merging, deploying, editing HANDOFF/STATUS) are blocked until the coordinator claims ` +
			`again with --force or releases it.`;
	} else if (current.kind === 'ok') {
		const { thread, since, sessionId } = current.state;
		text =
			sessionId === input.session_id
				? `You are the coordinator (thread "${thread}").`
				: `Coordinator active: thread "${thread}" (since ${since}). You are a facilitator for one ` +
					`task: before merging, deploying or editing HANDOFF/STATUS, check in with that thread ` +
					`(t3_thread_search by title, then t3_thread_send with your task, repo and branch). ` +
					`The coordinator merges every pull request.`;
	}
	if (!text) return null;
	return { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } };
}

// ---------------------------------------------------------------- entry points

function readStdin() {
	try {
		return fs.readFileSync(0, 'utf8');
	} catch {
		return '';
	}
}

function runHook(kind) {
	try {
		const input = JSON.parse(readStdin() || '{}');
		const out = kind === 'session-start' ? sessionStart(input) : preToolUse(input);
		if (out) process.stdout.write(JSON.stringify(out) + '\n');
	} catch (err) {
		// Fail open: an internal error must not block the session.
		process.stderr.write(`coordinator hook: ${err && err.message}\n`);
	}
	process.exit(0);
}

function runCli(argv) {
	const [action] = argv;
	const file = statePath();
	const current = readState(file);
	const describe = () => {
		if (current.kind === 'none') return 'No coordinator is active (no state file).';
		if (current.kind === 'malformed') return `State file ${file} is malformed: ${current.error}.`;
		const { thread, since, sessionId } = current.state;
		return `Coordinator: thread "${thread}", since ${since}, session ${sessionId.slice(0, 8)}…`;
	};
	if (action === 'status') {
		console.log(describe());
		console.log(`State file: ${file}`);
		return 0;
	}
	if (action === 'claim' || action === 'release') {
		// The PreToolUse hook has already written or removed the file by now.
		console.log(describe());
		if (action === 'claim' && current.kind !== 'ok') {
			console.error(
				'The claim is recorded by the PreToolUse hook in .claude/settings.json; run this ' +
					'command through Claude Code with the project hooks active.'
			);
			return 1;
		}
		return 0;
	}
	console.error(
		'Usage: node .claude/hooks/coordinator.mjs claim "<thread title>" [--force] | release [--force] | status'
	);
	return 2;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
	const argv = process.argv.slice(2);
	if (argv[0] === 'hook') runHook(argv[1]);
	else process.exit(runCli(argv));
}
