// Run with: node --test .claude/hooks/
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
	blockReason,
	commandOf,
	commandsOf,
	coordinatorOnlyAction,
	parseSegments,
	parseCoordinatorCommand,
	preToolUse,
	readState,
	sessionStart,
	statePath
} from './coordinator.mjs';

const SCRIPT = fileURLToPath(new URL('./coordinator.mjs', import.meta.url));
const HOLDER = 'session-holder';
const OTHER = 'session-other';

let dir;
let file;
beforeEach(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmt-coord-'));
	file = path.join(dir, '.claude', 'coordinator.local.json');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const bash = (session_id, command) => ({ session_id, tool_name: 'Bash', tool_input: { command } });
const run = (input) => preToolUse(input, { file, now: new Date('2026-12-08T10:00:00Z') });
const decision = (out) => out?.hookSpecificOutput?.permissionDecision ?? 'none';
const claim = (session, thread = 'Coordinator 12-08', extra = '') =>
	run(bash(session, `node .claude/hooks/coordinator.mjs claim "${thread}" ${extra}`));

describe('claim and release', () => {
	test('claim with no state file writes it', () => {
		assert.equal(claim(HOLDER), null);
		const s = readState(file);
		assert.equal(s.kind, 'ok');
		assert.deepEqual(s.state, {
			sessionId: HOLDER,
			thread: 'Coordinator 12-08',
			since: '2026-12-08T10:00:00.000Z'
		});
	});

	test('the holder can claim again (keeps since, updates the title)', () => {
		claim(HOLDER);
		assert.equal(
			preToolUse(bash(HOLDER, 'node .claude/hooks/coordinator.mjs claim "Renamed"'), {
				file,
				now: new Date('2026-12-09T00:00:00Z')
			}),
			null
		);
		const { state } = readState(file);
		assert.equal(state.thread, 'Renamed');
		assert.equal(state.since, '2026-12-08T10:00:00.000Z');
	});

	test('another session cannot claim without --force', () => {
		claim(HOLDER);
		const out = claim(OTHER, 'Mine');
		assert.equal(decision(out), 'deny');
		assert.match(out.hookSpecificOutput.permissionDecisionReason, /Coordinator 12-08/);
		assert.match(out.hookSpecificOutput.permissionDecisionReason, /maintainer/);
		assert.equal(readState(file).state.sessionId, HOLDER);
	});

	test('--force takes over', () => {
		claim(HOLDER);
		assert.equal(claim(OTHER, 'Mine', '--force'), null);
		assert.equal(readState(file).state.sessionId, OTHER);
		assert.equal(readState(file).state.thread, 'Mine');
	});

	test('claim without a title is blocked with usage', () => {
		const out = run(bash(HOLDER, 'node .claude/hooks/coordinator.mjs claim'));
		assert.equal(decision(out), 'deny');
		assert.match(out.hookSpecificOutput.permissionDecisionReason, /Usage/);
		assert.equal(readState(file).kind, 'none');
	});

	test('a lone claim with a relative path and single quotes is recognised', () => {
		assert.equal(run(bash(HOLDER, "node ./.claude/hooks/coordinator.mjs claim 'T 1'")), null);
		assert.equal(readState(file).state.thread, 'T 1');
	});

	test('claim chained after cd … && is denied and writes nothing', () => {
		const out = run(
			bash(HOLDER, 'cd "/repo" && node ./.claude/hooks/coordinator.mjs claim \'T 1\'')
		);
		assert.equal(decision(out), 'deny');
		assert.match(out.hookSpecificOutput.permissionDecisionReason, /on its own/);
		assert.equal(readState(file).kind, 'none');
	});

	describe('compound commands containing a coordinator command', () => {
		const compound = [
			'node .claude/hooks/coordinator.mjs status && gh pr merge 5',
			'node .claude/hooks/coordinator.mjs claim x; curl -s http://host:8421/hooks/deploy-test',
			'node .claude/hooks/coordinator.mjs release | cat',
			'node .claude/hooks/coordinator.mjs claim "$(gh pr merge 5)"'
		];
		for (const cmd of compound) {
			for (const [who, session] of [
				['holder', HOLDER],
				['non-holder', OTHER]
			]) {
				test(`${who}: ${cmd}`, () => {
					claim(HOLDER);
					const before = fs.readFileSync(file, 'utf8');
					const out = run(bash(session, cmd));
					assert.equal(decision(out), 'deny');
					assert.match(out.hookSpecificOutput.permissionDecisionReason, /on its own/);
					assert.equal(fs.readFileSync(file, 'utf8'), before, 'state unchanged');
				});
			}
		}

		test('no state file: still denied', () => {
			const out = run(bash(OTHER, 'node .claude/hooks/coordinator.mjs status && gh pr merge 5'));
			assert.equal(decision(out), 'deny');
			assert.equal(readState(file).kind, 'none');
		});
	});

	test('release by the holder removes the file', () => {
		claim(HOLDER);
		assert.equal(run(bash(HOLDER, 'node .claude/hooks/coordinator.mjs release')), null);
		assert.equal(readState(file).kind, 'none');
	});

	test('release by another session is blocked; --force works', () => {
		claim(HOLDER);
		assert.equal(decision(run(bash(OTHER, 'node .claude/hooks/coordinator.mjs release'))), 'deny');
		assert.equal(readState(file).kind, 'ok');
		assert.equal(run(bash(OTHER, 'node .claude/hooks/coordinator.mjs release --force')), null);
		assert.equal(readState(file).kind, 'none');
	});

	test('release with no file is a no-op', () => {
		assert.equal(run(bash(OTHER, 'node .claude/hooks/coordinator.mjs release')), null);
	});

	test('status is never blocked and changes nothing', () => {
		claim(HOLDER);
		assert.equal(run(bash(OTHER, 'node .claude/hooks/coordinator.mjs status')), null);
		assert.equal(readState(file).state.sessionId, HOLDER);
	});

	test('malformed file: claim blocked unless --force; release --force clears', () => {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, '{ not json');
		assert.equal(decision(claim(OTHER)), 'deny');
		assert.equal(decision(run(bash(OTHER, 'node .claude/hooks/coordinator.mjs release'))), 'deny');
		assert.equal(run(bash(OTHER, 'node .claude/hooks/coordinator.mjs release --force')), null);
		assert.equal(readState(file).kind, 'none');
		fs.writeFileSync(file, '[]');
		assert.equal(claim(OTHER, 'Fixed', '--force'), null);
		assert.equal(readState(file).state.thread, 'Fixed');
	});
});

describe('guard', () => {
	const merge = 'gh pr merge 12 --squash';

	test('no state file: everything allowed', () => {
		assert.equal(run(bash(OTHER, merge)), null);
		assert.equal(run(bash(OTHER, 'ssh unraid docker ps')), null);
		assert.equal(
			run({
				session_id: OTHER,
				tool_name: 'Edit',
				tool_input: { file_path: '/r/docs/dev/HANDOFF.md' }
			}),
			null
		);
	});

	test('holder: allowed', () => {
		claim(HOLDER);
		assert.equal(run(bash(HOLDER, merge)), null);
		assert.equal(
			run({
				session_id: HOLDER,
				tool_name: 'Write',
				tool_input: { file_path: 'docs/dev/STATUS.md' }
			}),
			null
		);
	});

	test('non-holder: blocked with the thread in the reason', () => {
		claim(HOLDER);
		const out = run(bash(OTHER, merge));
		assert.equal(decision(out), 'deny');
		assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
		assert.equal(out.hookSpecificOutput.permissionDecisionReason, blockReason('Coordinator 12-08'));
		assert.match(out.hookSpecificOutput.permissionDecisionReason, /t3_thread_send/);
	});

	test('non-holder: unrelated commands allowed', () => {
		claim(HOLDER);
		assert.equal(run(bash(OTHER, 'gh pr view 12')), null);
		assert.equal(run(bash(OTHER, 'git status && npm run lint')), null);
	});

	test('non-holder: Edit/Write/MultiEdit on coordinator docs blocked, others allowed', () => {
		claim(HOLDER);
		for (const [tool, p] of [
			['Edit', '/Users/x/repo/.claude/worktrees/a/docs/dev/HANDOFF.md'],
			['Write', 'docs/dev/STATUS.md'],
			['MultiEdit', '/repo/docs/dev/CHANGELOG.md']
		]) {
			const out = run({ session_id: OTHER, tool_name: tool, tool_input: { file_path: p } });
			assert.equal(decision(out), 'deny', `${tool} ${p}`);
		}
		for (const p of [
			'/repo/CHANGELOG.md',
			'/repo/docs/dev/dev-environments.md',
			'/repo/src/x.ts'
		]) {
			assert.equal(
				run({ session_id: OTHER, tool_name: 'Edit', tool_input: { file_path: p } }),
				null
			);
		}
	});

	test('non-holder: MCP merge tools blocked', () => {
		claim(HOLDER);
		for (const tool of [
			'mcp__t3-code__pull_request_merge',
			'mcp__plugin_github_github__merge_pull_request'
		]) {
			assert.equal(decision(run({ session_id: OTHER, tool_name: tool, tool_input: {} })), 'deny');
		}
	});

	test('malformed state file blocks coordinator-only actions for everyone', () => {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, '{"thread": 1}');
		const out = run(bash(HOLDER, merge));
		assert.equal(decision(out), 'deny');
		assert.match(out.hookSpecificOutput.permissionDecisionReason, /release --force/);
		assert.equal(run(bash(HOLDER, 'gh pr view 1')), null);
	});
});

describe('command detection', () => {
	const blocked = [
		'gh pr merge 12 --squash',
		'cd x && gh pr merge 12 --squash',
		'cd "/a b" && FOO=1 gh pr merge 12',
		'FOO=1 gh pr merge',
		'gh -R ayostepht/other pr merge 3 --merge',
		'gh pr merge --auto --squash 4',
		'git fetch; gh pr merge 5',
		'echo y | gh pr merge 5',
		'/opt/homebrew/bin/gh pr merge 5',
		'env GH_TOKEN=x gh pr merge 5',
		'bash -c "gh pr merge 5"',
		'(cd sub && gh pr merge 5)',
		'gh api -X PUT repos/o/r/pulls/12/merge',
		'curl -s -H "X-Token: $(cat /tmp/t)" http://host:8421/hooks/deploy-test',
		'curl -s http://host:8421/hooks/rehearse-test',
		'curl http://host:8421/hooks/backup-test',
		'curl -sS "http://host:8421/hooks/status"',
		'curl http://host:8421/hooks/logs-test?lines=50',
		'wget -qO- http://h/hooks/status',
		"ssh unraid 'docker ps'",
		'ssh root@unraid docker ps',
		'ssh -p 22 -o BatchMode=yes unraid uptime',
		'scp unraid:/tmp/x .',
		'security find-generic-password -s tmt-deployer -w',
		'TOKEN=$(security find-generic-password -s tmt-deployer -w); echo ok',
		'curl -H "X-Token: $(security find-generic-password -s tmt-deployer -w)" http://h/x'
	];
	for (const cmd of blocked) {
		test(`blocks: ${cmd}`, () => assert.notEqual(coordinatorOnlyAction(cmd), null));
	}

	const docWrites = [
		'echo x > docs/dev/HANDOFF.md',
		'echo x >> docs/dev/STATUS.md',
		'echo x >docs/dev/CHANGELOG.md',
		'printf "%s" x 1>> ./docs/dev/STATUS.md',
		'cd /repo && cat <<EOF > docs/dev/HANDOFF.md',
		'echo x | tee docs/dev/HANDOFF.md',
		'echo x | tee -a /repo/docs/dev/STATUS.md > /dev/null',
		"sed -i '' 's/a/b/' docs/dev/HANDOFF.md",
		"sed -i.bak -e 's/a/b/' docs/dev/STATUS.md",
		"sed --in-place 's/a/b/' docs/dev/CHANGELOG.md",
		"sed -Ei 's/a/b/' docs/dev/HANDOFF.md",
		'cp /tmp/HANDOFF.md docs/dev/HANDOFF.md',
		'mv -f /tmp/new.md docs/dev/STATUS.md',
		'cp /tmp/HANDOFF.md docs/dev/',
		'cp -t docs/dev /tmp/STATUS.md',
		'mv --target-directory=docs/dev /tmp/CHANGELOG.md'
	];
	for (const cmd of docWrites) {
		test(`blocks doc write: ${cmd}`, () =>
			assert.equal(coordinatorOnlyAction(cmd), 'editing HANDOFF/STATUS/CHANGELOG'));
	}

	const merges = [
		'curl -X PUT -H "Authorization: token x" https://api.github.com/repos/o/r/pulls/12/merge',
		'curl -sS -X PUT https://api.github.com/repos/o/r/pulls/12/merge -d \'{"merge_method":"squash"}\'',
		'wget --method=PUT https://api.github.com/repos/o/r/pulls/7/merge',
		'http PUT api.github.com/repos/o/r/pulls/7/merge',
		'curl -d \'{"query":"mutation { mergePullRequest(input: {}) { clientMutationId } }"}\' https://api.github.com/graphql',
		'gh api -X PUT repos/o/r/pulls/12/merge',
		"gh api graphql -f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'",
		'gh -R x/y pr merge 5',
		'gh pr --repo x/y merge 5',
		'gh pr -R x/y merge 5 --squash',
		'gh --repo=x/y pr merge 5'
	];
	for (const cmd of merges) {
		test(`blocks merge: ${cmd}`, () =>
			assert.equal(coordinatorOnlyAction(cmd), 'merging a pull request'));
	}

	test('non-holder Bash write to HANDOFF is denied through preToolUse', () => {
		claim(HOLDER);
		const out = run(bash(OTHER, 'echo note >> docs/dev/HANDOFF.md'));
		assert.equal(decision(out), 'deny');
		assert.equal(run(bash(HOLDER, 'echo note >> docs/dev/HANDOFF.md')), null);
	});

	const allowed = [
		'gh pr view 12',
		'gh pr checks 12',
		'gh pr list --state open',
		'gh pr create --base edge',
		'git merge origin/edge',
		'git log --oneline | grep merge',
		'ssh-keygen -l -f key',
		'ssh github.com',
		'ls ~/.ssh/unraid-notes',
		'node .claude/hooks/coordinator.mjs status',
		'security find-generic-password -s other-service -w',
		'npm run lint && npx prettier --check .claude/hooks',
		'',
		// Reading or writing elsewhere is fine.
		'cat docs/dev/HANDOFF.md',
		'git diff docs/dev/STATUS.md > /tmp/status.diff',
		'echo x > CHANGELOG.md',
		'tee /tmp/out.txt < docs/dev/STATUS.md',
		"sed -n '1,20p' docs/dev/HANDOFF.md",
		'cp docs/dev/HANDOFF.md /tmp/handoff.md',
		'mv /tmp/notes.md docs/dev/notes.md',
		'cp /tmp/x.md docs/dev/',
		// gh subcommands that only mention merge.
		'gh pr view 5 --json mergeable',
		'gh -R x/y pr view 5',
		'gh pr comment 5 --body merge',
		'curl -s https://api.github.com/repos/o/r/pulls/12',
		'gh api repos/o/r/pulls/12'
	];
	for (const cmd of allowed) {
		test(`allows: ${JSON.stringify(cmd)}`, () => assert.equal(coordinatorOnlyAction(cmd), null));
	}

	test('grep for the merge text is allowed (or at worst blocked, never a crash)', () => {
		assert.equal(coordinatorOnlyAction('grep "gh pr merge" CLAUDE.md'), null);
	});

	test('parseCoordinatorCommand', () => {
		assert.deepEqual(
			parseCoordinatorCommand('node .claude/hooks/coordinator.mjs claim "My thread"'),
			{
				action: 'claim',
				thread: 'My thread',
				force: false
			}
		);
		assert.deepEqual(
			parseCoordinatorCommand(
				'node "$CLAUDE_PROJECT_DIR/.claude/hooks/coordinator.mjs" release --force'
			),
			{ action: 'release', thread: null, force: true }
		);
		assert.equal(parseCoordinatorCommand('cat .claude/hooks/coordinator.mjs'), null);
		assert.equal(
			parseCoordinatorCommand('node .claude/hooks/coordinator.mjs hook pre-tool-use'),
			null
		);
	});
});

describe('hardening', () => {
	const CMD = 'node .claude/hooks/coordinator.mjs';
	const DOC = 'editing HANDOFF/STATUS/CHANGELOG';
	const only = (cmd, ctx) => coordinatorOnlyAction(cmd, ctx);
	const edit = (p, session = OTHER, cwd) => ({
		session_id: session,
		tool_name: 'Edit',
		tool_input: { file_path: p },
		...(cwd ? { cwd } : {})
	});

	test('the shipped settings allow only the read-only status command', () => {
		const settings = JSON.parse(
			fs.readFileSync(new URL('../settings.json', import.meta.url), 'utf8')
		);
		const rules = settings.permissions.allow.filter((r) => r.includes('coordinator.mjs'));
		assert.deepEqual(rules, ['Bash(node .claude/hooks/coordinator.mjs status)']);
	});

	describe('coordinator commands must stand alone and be exact', () => {
		const bad = [
			`${CMD} status > docs/dev/STATUS.md`,
			`${CMD} status 2>docs/dev/STATUS.md`,
			`${CMD} status extra`,
			`${CMD} status --force`,
			`${CMD} release extra`,
			`${CMD} release --force --force`,
			`${CMD} release >> notes.txt`,
			`${CMD} claim one two`,
			`${CMD} claim one --bogus`,
			`${CMD} claim --bogus`,
			`${CMD} claim one two --force`,
			`${CMD} claim one > out.txt`
		];
		for (const cmd of bad) {
			test(`denied: ${cmd}`, () => {
				claim(HOLDER);
				const before = fs.readFileSync(file, 'utf8');
				for (const session of [HOLDER, OTHER]) {
					assert.equal(decision(run(bash(session, cmd))), 'deny', session);
				}
				assert.equal(fs.readFileSync(file, 'utf8'), before, 'state unchanged');
			});
		}

		test('documented forms work, in either flag order', () => {
			assert.equal(run(bash(HOLDER, `${CMD} claim "A title" --force`)), null);
			assert.equal(readState(file).state.thread, 'A title');
			assert.equal(run(bash(HOLDER, `${CMD} claim --force Other`)), null);
			assert.equal(readState(file).state.thread, 'Other');
			assert.equal(run(bash(HOLDER, `${CMD} status`)), null);
			assert.equal(run(bash(HOLDER, `${CMD} release`)), null);
		});

		test('an unquoted multi-word title is now refused (quote it)', () => {
			const out = run(bash(HOLDER, `${CMD} claim My Thread`));
			assert.equal(decision(out), 'deny');
			assert.equal(readState(file).kind, 'none');
		});

		test('the script must be the first non-flag argument of node', () => {
			assert.equal(parseCoordinatorCommand(`node --import ./x.mjs ${CMD.slice(5)} claim T`), null);
			assert.equal(parseCoordinatorCommand(`node other.js ${CMD.slice(5)} claim T`), null);
			assert.equal(
				parseCoordinatorCommand(`node --no-warnings ${CMD.slice(5)} status`).action,
				'status'
			);
			assert.equal(run(bash(HOLDER, `node --import ./x.mjs ${CMD.slice(5)} claim T`)), null);
			assert.equal(readState(file).kind, 'none', 'not recorded as a claim');
		});

		test('a redirect into a coordinator doc is also caught by the normal guard', () => {
			claim(HOLDER);
			const out = run(bash(OTHER, `${CMD} release 2>docs/dev/STATUS.md`));
			assert.equal(decision(out), 'deny');
			assert.equal(readState(file).state.sessionId, HOLDER);
		});
	});

	describe('reserved words and wrapper flags', () => {
		const merges = [
			'if true; then gh pr merge 1; fi',
			'if gh pr merge 1; then echo ok; fi',
			'while true; do gh pr merge 1; done',
			'until false; do gh pr merge 1; done',
			'if true; then true; elif true; then gh pr merge 1; else true; fi',
			'! gh pr merge 1',
			'{ gh pr merge 1; }',
			'sudo -u x gh pr merge 1',
			'sudo -g wheel -u x gh pr merge 1',
			'timeout -s KILL 5 gh pr merge 1',
			'timeout -k 2 -s TERM 5 gh pr merge 1',
			'nice -n 5 gh pr merge 1',
			'env -u FOO gh pr merge 1',
			'env -u FOO BAR=1 gh pr merge 1',
			'xargs -n 1 gh pr merge',
			'xargs -I {} gh pr merge {}',
			'xargs -P 4 -n 1 gh pr merge'
		];
		for (const cmd of merges)
			test(`blocks: ${cmd}`, () => assert.equal(only(cmd), 'merging a pull request'));

		const others = [
			['if true; then ssh unraid uptime; fi', 'connecting to Unraid'],
			['while true; do curl http://h/hooks/status; done', 'a test-copy deployer hook'],
			['then security find-generic-password -s tmt-deployer -w', 'reading the deployer token']
		];
		for (const [cmd, label] of others) test(`blocks: ${cmd}`, () => assert.equal(only(cmd), label));

		for (const cmd of [
			'sudo -u x ls',
			'if true; then echo merge; fi',
			'timeout -s KILL 5 gh pr view 1',
			'xargs -n 1 echo',
			'env -u FOO gh pr view 1'
		])
			test(`allows: ${cmd}`, () => assert.equal(only(cmd), null));

		test('commandOf skips reserved words and value flags', () => {
			assert.deepEqual(commandOf(['then', 'gh', 'pr']), { cmd: 'gh', args: ['pr'], start: 1 });
			assert.equal(commandOf(['sudo', '-u', 'root', 'ls']).cmd, 'ls');
		});
	});

	describe('redirections', () => {
		test('parseSegments records targets apart from arguments', () => {
			const [seg] = parseSegments('echo x>f');
			assert.deepEqual([...seg], ['echo', 'x']);
			assert.deepEqual(seg.redirs, [{ op: '>', target: 'f' }]);
			const [seg2] = parseSegments('cmd a 2>&1 >> out.txt <in.txt');
			assert.deepEqual([...seg2], ['cmd', 'a']);
			assert.deepEqual(seg2.redirs, [
				{ op: '>&', target: '1' },
				{ op: '>>', target: 'out.txt' },
				{ op: '<', target: 'in.txt' }
			]);
			assert.deepEqual(parseSegments('echo x &>f')[0].redirs, [{ op: '&>', target: 'f' }]);
			assert.deepEqual(parseSegments('echo x >|f')[0].redirs, [{ op: '>|', target: 'f' }]);
		});

		test('a quoted or escaped operator is a plain word', () => {
			const [seg] = parseSegments(`echo '>' "a>b" c\\>d`);
			assert.deepEqual([...seg], ['echo', '>', 'a>b', 'c>d']);
			assert.deepEqual(seg.redirs, []);
		});

		const blocked = [
			'echo x>docs/dev/STATUS.md',
			'echo x>>docs/dev/STATUS.md',
			'echo x>|docs/dev/STATUS.md',
			'echo x&>docs/dev/STATUS.md',
			'echo x &>> docs/dev/STATUS.md',
			'echo x >& docs/dev/STATUS.md',
			'echo x 2>docs/dev/STATUS.md',
			'echo x 2>&1 > docs/dev/STATUS.md',
			'> docs/dev/STATUS.md',
			'echo "x" > "docs/dev/STATUS.md"',
			'true;echo x>docs/dev/HANDOFF.md'
		];
		for (const cmd of blocked) test(`blocks: ${cmd}`, () => assert.equal(only(cmd), DOC));

		const allowed = [
			"echo '>' docs/dev/STATUS.md",
			'echo "x > docs/dev/STATUS.md"',
			'echo a\\>docs/dev/STATUS.md',
			'cat < docs/dev/STATUS.md',
			'cat<docs/dev/STATUS.md',
			'make 2>&1 | tee build.log',
			'echo x >/dev/null 2>&1',
			'echo x>other.md'
		];
		for (const cmd of allowed) test(`allows: ${cmd}`, () => assert.equal(only(cmd), null));
	});

	describe('ordinary commands stay allowed for a facilitator', () => {
		const ok = [
			'gh pr view 1 --json mergeStateStatus',
			'gh pr list',
			'git merge origin/edge',
			'echo "gh pr merge" > /dev/null',
			'echo "gh pr merge"',
			'npx prettier --write docs/dev/dev-environments.md',
			'npx prettier --write docs/architecture.md',
			'echo x > docs/architecture.md'
		];
		for (const cmd of ok)
			test(`allows: ${cmd}`, () => {
				claim(HOLDER);
				assert.equal(run(bash(OTHER, cmd)), null);
			});

		test('editing docs/architecture.md and dev-environments.md is allowed', () => {
			claim(HOLDER);
			for (const p of ['docs/architecture.md', 'docs/dev/dev-environments.md'])
				assert.equal(run(edit(p)), null, p);
		});
	});

	describe('protected paths are resolved', () => {
		beforeEach(() => {
			fs.mkdirSync(path.join(dir, 'docs', 'dev'), { recursive: true });
			fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
			fs.writeFileSync(path.join(dir, 'docs', 'dev', 'STATUS.md'), 'x');
			fs.symlinkSync(path.join(dir, 'docs', 'dev'), path.join(dir, 'linkdocs'));
			fs.symlinkSync(path.join(dir, 'docs', 'dev', 'STATUS.md'), path.join(dir, 'notes.md'));
			claim(HOLDER);
		});
		const rootRun = (input) =>
			preToolUse(input, { file, root: dir, now: new Date('2026-12-08T10:00:00Z') });

		test('dot segments, absolute paths, a parent cwd, symlinked folders and files', () => {
			const paths = [
				['./docs/dev/../dev/STATUS.md', dir],
				['docs/dev/sub/../STATUS.md', dir], // the folder in the middle does not exist
				[path.join(dir, 'docs', 'dev', 'STATUS.md')],
				[path.join(fs.realpathSync(dir), 'docs', 'dev', 'STATUS.md')],
				['../docs/dev/STATUS.md', path.join(dir, 'src')],
				['linkdocs/STATUS.md', dir],
				['notes.md', dir],
				['/elsewhere/checkout/docs/dev/STATUS.md']
			];
			for (const [p, cwd] of paths) assert.equal(decision(rootRun(edit(p, OTHER, cwd))), 'deny', p);
			assert.equal(rootRun(edit('./docs/dev/../dev/STATUS.md', HOLDER, dir)), null);
		});

		test('neighbours are not caught', () => {
			for (const p of ['docs/dev/STATUS.md.bak', 'docs/STATUS.md', 'src/x.ts', 'linkdocs/other.md'])
				assert.equal(rootRun(edit(p, OTHER, dir)), null, p);
		});

		test('shell writes resolve the same way', () => {
			const ctx = { cwd: path.join(dir, 'src'), root: dir };
			for (const cmd of [
				'echo x > ../docs/dev/STATUS.md',
				'echo x > ./../docs/dev/../dev/STATUS.md',
				`tee -a ${path.join(dir, 'docs', 'dev', 'STATUS.md')}`,
				'cp /tmp/a ../linkdocs/STATUS.md',
				'cp /tmp/STATUS.md ../docs/dev/'
			])
				assert.equal(only(cmd, ctx), DOC, cmd);
			assert.equal(only('echo x > STATUS.md', ctx), null);
		});

		test('case: status.md is STATUS.md on macOS and Windows only', () => {
			const caseInsensitive = process.platform === 'darwin' || process.platform === 'win32';
			const out = rootRun(edit('docs/dev/status.md', OTHER, dir));
			assert.equal(decision(out), caseInsensitive ? 'deny' : 'none');
		});
	});
});

describe('second hardening round', () => {
	const DOC = 'editing HANDOFF/STATUS/CHANGELOG';
	const MERGE = 'merging a pull request';
	const only = (cmd, ctx) => coordinatorOnlyAction(cmd, ctx);
	const edit = (p, cwd) => ({
		session_id: OTHER,
		tool_name: 'Edit',
		tool_input: { file_path: p },
		cwd
	});
	let ctx;
	beforeEach(() => {
		fs.mkdirSync(path.join(dir, 'docs', 'dev'), { recursive: true });
		fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
		fs.mkdirSync(path.join(dir, '.claude', 'worktrees', 'w1', 'docs', 'dev'), { recursive: true });
		ctx = { cwd: dir, root: dir };
		claim(HOLDER);
	});

	describe('absolute and root-relative forms', () => {
		const spellings = (name) => [
			[`docs/dev/${name}`, dir],
			[`./docs/dev/${name}`, dir],
			[`docs/dev/../dev/${name}`, dir],
			[`../docs/dev/${name}`, path.join(dir, 'src')],
			[`../../docs/dev/${name}`, path.join(dir, 'docs', 'dev')],
			[path.join(dir, 'docs', 'dev', name), '/'],
			[path.join(fs.realpathSync(dir), 'docs', 'dev', name), '/'],
			// another worktree of the repository, inside and outside the root
			[path.join(dir, '.claude', 'worktrees', 'w1', 'docs', 'dev', name), '/'],
			[`docs/dev/${name}`, path.join(dir, '.claude', 'worktrees', 'w1')],
			[`/somewhere/else/checkout/docs/dev/${name}`, dir]
		];
		for (const name of ['HANDOFF.md', 'STATUS.md', 'CHANGELOG.md'])
			test(`${name}: every spelling is caught`, () => {
				for (const [p, cwd] of spellings(name))
					assert.equal(
						decision(
							preToolUse(edit(p, cwd), { file, root: dir, now: new Date('2026-12-08T10:00:00Z') })
						),
						'deny',
						`${p} from ${cwd}`
					);
			});

		test('shell writes use the same forms', () => {
			for (const cmd of [
				`echo x > ${path.join(dir, 'docs', 'dev', 'STATUS.md')}`,
				'echo x > ../docs/dev/HANDOFF.md',
				`tee ${path.join(dir, '.claude', 'worktrees', 'w1', 'docs', 'dev', 'CHANGELOG.md')}`
			])
				assert.equal(only(cmd, { cwd: path.join(dir, 'src'), root: dir }), DOC, cmd);
		});

		test('neighbours stay allowed in every form', () => {
			for (const p of [
				path.join(dir, 'docs', 'dev', 'notes.md'),
				path.join(dir, 'docs', 'STATUS.md'),
				path.join(dir, 'STATUS.md'),
				'/somewhere/else/docs/dev/STATUS.md.bak'
			])
				assert.equal(
					preToolUse(edit(p, dir), { file, root: dir, now: new Date('2026-12-08T10:00:00Z') }),
					null,
					p
				);
		});
	});

	describe('symlinks are resolved, also when parts do not exist', () => {
		beforeEach(() => {
			const link = (target, name) => fs.symlinkSync(target, path.join(dir, name));
			link(path.join(dir, 'docs', 'dev'), 'to_dev');
			// a folder link whose target does not exist, but resolves to docs/dev lexically
			link(path.join('docs', 'dev', 'nosuch', '..'), 'nodev');
			// a dangling file link whose target is a protected doc that does not exist yet
			link(path.join(dir, 'docs', 'dev', 'CHANGELOG.md'), 'ghostdoc');
			link('ghostdoc', 'hop2');
			link('hop2', 'hop1');
			// loops and a chain longer than the limit
			link('loop_b', 'loop_a');
			link('loop_a', 'loop_b');
			for (let n = 0; n < 10; n++) link(`chain${n + 1}`, `chain${n}`);
			link(path.join(dir, 'docs', 'dev', 'STATUS.md'), 'chain10');
		});
		const caught = (p, cwd = dir) =>
			decision(preToolUse(edit(p, cwd), { file, root: dir, now: new Date() })) === 'deny';

		test('a folder link addressed through to a protected file', () => {
			assert.ok(caught('to_dev/STATUS.md'));
			assert.ok(caught('to_dev/HANDOFF.md'));
			assert.ok(caught('../to_dev/STATUS.md', path.join(dir, 'src')));
		});

		test('a missing parent folder does not fail open', () => {
			assert.ok(caught('nodev/STATUS.md'));
			assert.ok(caught('to_dev/not/there/../../HANDOFF.md'));
			assert.equal(only('echo x > nodev/CHANGELOG.md', ctx), DOC);
		});

		test('a dangling symlink to a protected doc, also through a chain of links', () => {
			assert.ok(caught('ghostdoc'));
			assert.ok(caught('hop1'));
			assert.equal(only('echo x > hop1', ctx), DOC);
			assert.equal(only('tee ghostdoc', ctx), DOC);
		});

		test('a protected doc that is itself a link, reached through a linked folder', () => {
			fs.mkdirSync(path.join(dir, 'other'));
			fs.symlinkSync(
				path.join(dir, 'docs', 'dev', 'HANDOFF.md'),
				path.join(dir, 'other', 'note.md')
			);
			fs.symlinkSync(path.join(dir, 'other'), path.join(dir, 'via_other'));
			fs.writeFileSync(path.join(dir, 'docs', 'dev', 'HANDOFF.md'), 'x');
			assert.ok(caught('via_other/note.md'));
			// the same, with the final target not existing (dangling)
			fs.rmSync(path.join(dir, 'docs', 'dev', 'HANDOFF.md'));
			assert.ok(caught('via_other/note.md'));
			assert.equal(only('echo x > via_other/note.md', ctx), DOC);
		});

		test('loops and over-long chains do not crash and are not protected', () => {
			assert.ok(!caught('loop_a'));
			assert.ok(!caught('chain0'), 'beyond the limit of 8 links');
			assert.ok(caught('chain3'), 'within the limit');
		});

		test('a link to something else stays allowed', () => {
			fs.symlinkSync(path.join(dir, 'src'), path.join(dir, 'to_src'));
			assert.ok(!caught('to_src/x.ts'));
		});
	});

	describe('wrapper flags', () => {
		const merges = [
			'time gh pr merge 1',
			'time -p gh pr merge 1',
			'time -f %e gh pr merge 1',
			'command gh pr merge 1',
			'nohup gh pr merge 1',
			'stdbuf -oL gh pr merge 1',
			'stdbuf -o L gh pr merge 1',
			'ionice -c 3 gh pr merge 1',
			'ionice -n 7 -c2 gh pr merge 1',
			'setsid gh pr merge 1',
			'setsid -f gh pr merge 1',
			'sudo --user root gh pr merge 1',
			'sudo --chdir /tmp --user=root gh pr merge 1',
			'sudo -n -u root gh pr merge 1',
			'timeout --signal KILL 5 gh pr merge 1',
			'timeout --kill-after=2 5 gh pr merge 1',
			'nice --adjustment 5 gh pr merge 1',
			'nice -n5 gh pr merge 1',
			'env --unset FOO gh pr merge 1',
			'env --chdir /tmp gh pr merge 1',
			'env -P /usr/bin gh pr merge 1',
			'env -i gh pr merge 1',
			'xargs --max-args 1 gh pr merge',
			'xargs --max-procs=2 gh pr merge',
			'xargs -J % gh pr merge %',
			'xargs -0 -n1 gh pr merge',
			'caffeinate -t 5 gh pr merge 1',
			'exec -a x gh pr merge 1'
		];
		for (const cmd of merges) test(`blocks: ${cmd}`, () => assert.equal(only(cmd), MERGE));

		const splits = [
			"env -S 'gh pr merge 1'",
			'env --split-string "gh pr merge 1"',
			'env --split-string="gh pr merge 1"',
			'env -S"gh pr merge 1"',
			'env FOO=1 -S "gh pr merge 1"',
			'env -S \'sh -c "gh pr merge 1"\'',
			"sudo env -S 'gh pr merge 1'"
		];
		for (const cmd of splits) test(`env -S: ${cmd}`, () => assert.equal(only(cmd), MERGE));

		test('xargs: --max-lines, --eof and --replace take no separate value', () => {
			for (const cmd of [
				'xargs --max-lines gh pr merge 1',
				'xargs --eof gh pr merge 1',
				'xargs --replace gh pr merge 1',
				'xargs --max-lines=1 gh pr merge 1',
				'xargs --eof=END gh pr merge 1'
			])
				assert.equal(only(cmd), MERGE, cmd);
			assert.equal(commandOf(['xargs', '--max-lines', 'gh', 'pr']).cmd, 'gh');
			assert.equal(only('xargs --max-lines echo hi'), null);
		});

		test('env -S inside a flag cluster, as an abbreviation, or behind an unknown flag', () => {
			for (const cmd of [
				'env -iS "gh pr merge 1"',
				'env -i0vS "gh pr merge 1"',
				'env -iS"gh pr merge 1"',
				'env --split "gh pr merge 1"',
				'env --split-s "gh pr merge 1"',
				'env --split="gh pr merge 1"',
				'env --frobnicate "gh pr merge 1"',
				'env --frobnicate="gh pr merge 1"',
				'env -Z FOO=1 "gh pr merge 1"',
				'env -Z FOO="gh pr merge 1" x'
			])
				assert.equal(only(cmd), MERGE, cmd);
		});

		test('env -S also reaches other guards', () => {
			assert.equal(only("env -S 'ssh unraid uptime'"), 'connecting to Unraid');
			assert.equal(only("env -S 'tee docs/dev/STATUS.md'", ctx), DOC);
		});

		test('an unrecognised wrapper flag: every later word may start the command', () => {
			for (const cmd of [
				'sudo --frobnicate gh pr merge 1',
				'sudo --frobnicate x gh pr merge 1',
				'timeout --frobnicate 5 gh pr merge 1',
				'time --frobnicate gh pr merge 1',
				'xargs -Z 3 gh pr merge',
				'nice -q 4 gh pr merge 1',
				'setsid -Q x gh pr merge 1',
				'sudo -Q -u x ssh unraid uptime'
			])
				assert.notEqual(only(cmd), null, cmd);
			assert.equal(only('sudo --frobnicate tee docs/dev/STATUS.md', ctx), DOC);
		});

		test('commandsOf lists the primary command first, then the fail-closed alternates', () => {
			const [first, ...rest] = commandsOf(['sudo', '--frobnicate', 'x', 'gh', 'pr']);
			assert.equal(first.cmd, 'x');
			assert.deepEqual(
				rest.map((c) => c.cmd),
				['gh', 'pr']
			);
			assert.equal(commandsOf(['sudo', '-n', 'true']).length, 1);
		});

		for (const cmd of [
			'env FOO=1 npm test',
			'env -i FOO="a b" npm test',
			'env -iv FOO="a b" npm test',
			'time git status',
			'sudo -n true',
			'timeout 30 gh pr view 1',
			'nice -n 5 npm run lint',
			'stdbuf -oL cat x',
			'env -S "npm test"',
			'env -i PATH=/bin ls',
			'xargs -n 1 echo merge',
			'setsid sleep 1',
			'time -p gh pr list'
		])
			test(`allows for a facilitator: ${cmd}`, () => {
				assert.equal(only(cmd), null);
				assert.equal(run(bash(OTHER, cmd)), null);
			});
	});
});

describe('session start', () => {
	const ctx = (out) => out?.hookSpecificOutput?.additionalContext;

	test('no file: nothing', () => {
		assert.equal(sessionStart({ session_id: OTHER }, { file }), null);
	});

	test('holder: told it is the coordinator', () => {
		claim(HOLDER);
		const out = sessionStart({ session_id: HOLDER }, { file });
		assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart');
		assert.equal(ctx(out), 'You are the coordinator (thread "Coordinator 12-08").');
	});

	test('other session: told it is a facilitator', () => {
		claim(HOLDER);
		const text = ctx(sessionStart({ session_id: OTHER }, { file }));
		assert.match(
			text,
			/^Coordinator active: thread "Coordinator 12-08" \(since 2026-12-08T10:00:00.000Z\)/
		);
		assert.match(text, /t3_thread_search/);
		assert.match(text, /The coordinator merges every pull request\./);
	});
});

describe('state path and script entry points', () => {
	test('resolves to the main repository root from a worktree', () => {
		const repo = path.join(dir, 'repo');
		fs.mkdirSync(repo);
		const git = (...a) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
		git('init', '-q', '-b', 'main');
		git(
			'-c',
			'user.email=t@example.invalid',
			'-c',
			'user.name=t',
			'commit',
			'-q',
			'--allow-empty',
			'-m',
			'x'
		);
		git('worktree', 'add', '-q', path.join(repo, '.claude', 'worktrees', 'w1'));
		const real = fs.realpathSync(repo);
		const fromWorktree = statePath(path.join(repo, '.claude', 'worktrees', 'w1'));
		assert.equal(fs.realpathSync(path.dirname(path.dirname(fromWorktree))), real);
		assert.equal(path.basename(fromWorktree), 'coordinator.local.json');
		assert.equal(fs.realpathSync(path.dirname(path.dirname(statePath(repo)))), real);
	});

	const hook = (kind, input, raw) =>
		spawnSync(process.execPath, [SCRIPT, 'hook', kind], {
			input: raw ?? JSON.stringify(input),
			encoding: 'utf8',
			env: { ...process.env, TMT_COORDINATOR_STATE: file }
		});

	test('pre-tool-use via stdin: claim, then a facilitator merge is denied', () => {
		let r = hook('pre-tool-use', bash(HOLDER, 'node .claude/hooks/coordinator.mjs claim "C"'));
		assert.equal(r.status, 0);
		assert.equal(r.stdout, '');
		r = hook('pre-tool-use', bash(OTHER, 'gh pr merge 1'));
		assert.equal(r.status, 0);
		assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');
	});

	test('session-start via stdin', () => {
		hook('pre-tool-use', bash(HOLDER, 'node .claude/hooks/coordinator.mjs claim "C"'));
		const r = hook('session-start', { session_id: OTHER, source: 'startup' });
		assert.equal(r.status, 0);
		assert.match(JSON.parse(r.stdout).hookSpecificOutput.additionalContext, /^Coordinator active/);
	});

	test('fails open on malformed hook input', () => {
		const r = hook('pre-tool-use', null, '{ nope');
		assert.equal(r.status, 0);
		assert.equal(r.stdout, '');
	});
});
