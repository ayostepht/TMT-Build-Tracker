import { expect, test } from './fixtures';
import { ownerWithBuild } from './helpers';
import type { Page } from '@playwright/test';

// Print planner: the availability calendar (PlanCalendar.svelte). One calendar for the workspace: marking a
// day out or changing its hours applies to every printer. Printers are "Not connected" ones.
//
// test.fixme: PlanCalendar is not mounted anywhere yet. Once it sits in the Plan view (props: printers,
// canEdit, now), drop the fixme and set CAL_HOST below to the segment that shows it.

const originOf = (page: Page) => new URL(page.url()).origin;

async function addPrinter(page: Page, org: string, name: string): Promise<string> {
	const r = await page.request.post('/api/printers', {
		data: { organizationId: org, name, kind: 'manual' },
		headers: { origin: originOf(page) }
	});
	expect(r.ok()).toBe(true);
	return ((await r.json()) as { printer: { id: string } }).printer.id;
}

test.fixme('the calendar shows usual hours, marks a day out, changes hours and resets them', async ({
	page
}) => {
	test.setTimeout(150_000);
	const { buildId } = await ownerWithBuild(page, 'plancal');
	const org = (
		(await (await page.request.get(`/api/builds/${buildId}/printer-jobs`)).json()) as {
			organizationId: string;
		}
	).organizationId;
	const id = await addPrinter(page, org, `Cal ${Date.now().toString(36)}`);
	const put = await page.request.put(`/api/printers/${id}/schedule`, {
		data: {
			schedule: {
				tz: 'America/Chicago',
				windows: [{ days: [0, 1, 2, 3, 4, 5, 6], start: '18:00', end: '22:00' }]
			}
		},
		headers: { origin: originOf(page) }
	});
	expect(put.ok()).toBe(true);

	await page.goto(`/builds/${buildId}/print`);
	await page.getByTestId('print-view-plan').click(); // CAL_HOST: where the calendar is mounted
	const cal = page.getByTestId('plan-calendar');
	await expect(cal).toBeVisible();
	await expect(cal.getByTestId('pcal-day')).toHaveCount(7);
	await expect(cal.getByTestId('pcal-prev')).toBeDisabled();

	// Pick the last day of this week that is still today or later.
	const day = cal
		.getByTestId('pcal-day')
		.filter({ hasNot: page.locator('[disabled]') })
		.last();
	await expect(day).toHaveAccessibleName(/18:00–22:00/);

	// Mark it out.
	await day.click();
	const sheet = page.getByTestId('pcal-sheet');
	await sheet.getByTestId('pcal-out').click();
	await expect(sheet.getByTestId('pcal-out')).toHaveAttribute('aria-pressed', 'true');
	await sheet.getByTestId('pcal-save').click();
	await expect(sheet).toBeHidden();
	await expect(day).toHaveAccessibleName(/out/);

	// Other hours that day: the day is "changed".
	await day.click();
	await sheet.getByTestId('pcal-out').click(); // back to hours
	await sheet.getByTestId('pcal-start').first().fill('09:00');
	await sheet.getByTestId('pcal-end').first().fill('12:00');
	await sheet.getByTestId('pcal-save').click();
	await expect(day).toHaveAccessibleName(/09:00–12:00, changed/);

	// Reset to the usual hours.
	await day.click();
	await sheet.getByTestId('pcal-reset').click();
	await expect(day).toHaveAccessibleName(/18:00–22:00$/);

	// Next week, then back; the previous button works again only after going forward.
	await cal.getByTestId('pcal-next').click();
	await expect(cal.getByTestId('pcal-prev')).toBeEnabled();
});
