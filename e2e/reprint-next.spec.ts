import { expect, test } from './fixtures';
import { ownerWithBuild } from './helpers';
import type { Page } from '@playwright/test';

/**
 * A plate waiting for a reprint after a failed print is planned first on an eligible printer, and the
 * two places that name the next plate agree: the chapter page card ("Next on <printer>: Plate N") and
 * the Print tab's "Next up on <printer>" line. Every test makes its own user, workspace, printer and
 * build; no template-level data changes. Screenshots go to REPRINT_NEXT_SHOTS when it is set (a
 * folder outside the repo).
 */
const SHOTS = process.env.REPRINT_NEXT_SHOTS;
const settled = (page: Page) => page.waitForLoadState('networkidle');
const origin = (page: Page) => ({ origin: new URL(page.url()).origin });
const shot = async (page: Page, name: string) => {
	if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};

interface ViewJson {
	plates: { number: number; parts: string[]; perPartRuns: boolean }[];
	filaments: { key: string }[];
}

async function viewOf(page: Page, buildId: string): Promise<ViewJson> {
	return (await (await page.request.get(`/api/builds/${buildId}/view`)).json()) as ViewJson;
}

/** The plate numbers the chapter card and the Print tab name for the one printer. */
async function nextPlates(page: Page, chapterUrl: string, buildId: string, printer: string) {
	await page.goto(chapterUrl);
	await settled(page);
	const card = page
		.getByTestId('next-up-printer')
		.filter({ hasText: `Next on ${printer}:` })
		.first();
	await expect(card).toBeVisible();
	const onCard = Number(await card.getAttribute('data-plate'));

	await page.goto(`/builds/${buildId}/print`);
	await settled(page);
	const line = page
		.getByTestId('next-up-row')
		.filter({ hasText: `Next up on ${printer}:` })
		.first();
	await expect(line).toBeVisible();
	const onPrint = Number(await line.getByTestId('next-up-plate').getAttribute('data-plate'));
	return { onCard, onPrint };
}

for (const { label, width, height } of [
	{ label: 'desktop', width: 1440, height: 900 },
	{ label: 'phone', width: 390, height: 844 }
]) {
	test(`${label}: a failed plate is next on the printer, and the chapter card and Print tab agree`, async ({
		page
	}) => {
		test.setTimeout(180_000);
		await page.setViewportSize({ width, height });
		const { buildId, chapterUrl } = await ownerWithBuild(page, `reprint-${label}`);

		// New builds start with no spools, which would hold every plate: enter plenty.
		const v = await viewOf(page, buildId);
		for (const f of v.filaments) {
			const r = await page.request.patch(`/api/builds/${buildId}/filaments/${f.key}`, {
				data: { spools: 20 },
				headers: origin(page)
			});
			expect(r.ok(), await r.text()).toBe(true);
		}

		// One printer that can print every plate.
		const org = (
			(await (await page.request.get(`/api/builds/${buildId}/printer-jobs`)).json()) as {
				organizationId: string;
			}
		).organizationId;
		const printer = `Reprint ${label} ${Date.now().toString(36)}`;
		const made = await page.request.post('/api/printers', {
			data: { organizationId: org, name: printer, kind: 'manual' },
			headers: origin(page)
		});
		expect(made.ok(), await made.text()).toBe(true);

		// Before any failure the plan starts with the first unstarted plate.
		const whole = v.plates.filter((p) => !p.perPartRuns && p.parts.length >= 1);
		expect(whole.length).toBeGreaterThanOrEqual(3);
		const before = await nextPlates(page, chapterUrl, buildId, printer);
		expect(before.onCard).toBe(before.onPrint);

		// A later plate fails and waits for a reprint.
		const failed = whole[whole.length - 1].number;
		expect(failed).not.toBe(before.onCard);
		const d = new Date();
		const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
		const run = await page.request.post(`/api/builds/${buildId}/runs`, {
			headers: origin(page),
			data: {
				plateNumber: failed,
				partSlug: null,
				partSlugs: null,
				date,
				result: 'Failed',
				grams: 20,
				hours: 1,
				printer,
				note: ''
			}
		});
		expect(run.ok(), await run.text()).toBe(true);

		// Both places now name the failed plate.
		const after = await nextPlates(page, chapterUrl, buildId, printer);
		expect(after.onCard).toBe(failed);
		expect(after.onPrint).toBe(failed);
		await shot(page, `print-tab-${label}`);
		await page.goto(chapterUrl);
		await settled(page);
		await shot(page, `chapter-${label}`);
	});
}
