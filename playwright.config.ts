import { existsSync } from 'node:fs';
import { defineConfig, devices, webkit } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4173);
const DB_DIR = 'data/e2e';
// The server runs from a private copy of the build, not from `build/`. Any other `npm run build`
// in the same checkout during a run (a verifier, a preview, another agent) replaces the hashed
// client chunks under a running server; the entry chunk 404s, pages never hydrate, sign-up
// submits natively and every test that signs up fails on `/signup?` for the rest of the run.
// Same idea as `npm run preview:demo`. The copy sits under DB_DIR, so package resolution still
// walks up to the repo's node_modules, and cwd stays the repo root (migrations load from ./drizzle).
const APP_DIR = `${DB_DIR}/app`;
// E2E_BASE_URL points the suite at an already running instance (for example the Docker image).
const EXTERNAL = process.env.E2E_BASE_URL;
// WebKit runs only the real-mouse drag spec (plan-drag.spec.ts). The project exists only when the WebKit
// browser is installed (`npx playwright install webkit`); without it the spec runs in Chromium alone, with
// no failure. CI installs WebKit in its own job and runs `--project=webkit`; the Chromium shards run
// `--project=chromium`. Naming a project that does not exist makes Playwright exit 1, so that job cannot
// pass with zero tests.
const HAS_WEBKIT = (() => {
	try {
		return existsSync(webkit.executablePath());
	} catch {
		return false;
	}
})();

// The app runs in production mode against a fresh SQLite file per run, over plain
// http on 127.0.0.1 with PUBLIC_URL unset, which is the "open it by LAN IP" case.
export default defineConfig({
	testDir: 'e2e',
	outputDir: 'test-results',
	reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
	fullyParallel: false,
	workers: 1,
	retries: process.env.CI ? 1 : 0,
	timeout: 60_000,
	expect: { timeout: 10_000 },
	use: {
		baseURL: EXTERNAL ?? `http://127.0.0.1:${PORT}`,
		trace: 'retain-on-failure'
	},
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		...(HAS_WEBKIT
			? [
					{
						name: 'webkit',
						testMatch: /plan-drag\.spec\.ts/,
						use: { ...devices['Desktop Safari'] }
					}
				]
			: [])
	],
	webServer: EXTERNAL
		? undefined
		: {
				command: `rm -rf ${DB_DIR} && mkdir -p ${DB_DIR} && npm run build && cp -R build ${APP_DIR} && node --import ./scripts/proxy-origin.mjs ${APP_DIR}`,
				url: `http://127.0.0.1:${PORT}/api/health`,
				timeout: 240_000,
				reuseExistingServer: false,
				stdout: 'ignore',
				stderr: 'pipe',
				env: {
					NODE_ENV: 'production',
					HOST: '127.0.0.1',
					PORT: String(PORT),
					DATABASE_URL: `${DB_DIR}/tmt.db`,
					BETTER_AUTH_SECRET: 'e2e-secret-not-for-production-0123456789abcdef',
					BODY_SIZE_LIMIT: '1100M',
					// A low 3MF limit makes the browser's slim path reachable with a few-MB file
					// (plates-upload.spec.ts); the other specs upload files of a few KB (at most ~1.7 MB).
					MAX_3MF_MB: '4',
					// Behave like an install behind one trusted reverse proxy: the client address
					// (and so the Better Auth rate-limit key) comes from X-Forwarded-For, which
					// the fixtures set per context. A request without it gets 400 on /api/auth/*.
					ADDRESS_HEADER: 'x-forwarded-for',
					XFF_DEPTH: '1',
					PUBLIC_URL: '',
					BETTER_AUTH_URL: '',
					ORIGIN: '',
					// A fixed site admin so specs do not depend on who signs up first.
					ADMIN_EMAILS: 'e2e-admin@example.test',
					// The suite runs without the bundled MakeGood kit (specs cover the "missing" state).
					KITPACK_DIR: `${DB_DIR}/no-kitpacks`,
					KITPACK_DOWNLOAD: 'off'
				}
			}
});
