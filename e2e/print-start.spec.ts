import { expect, test } from './fixtures';
import { ownerWithBuild, plateBlock, row, rows, setGroupBy } from './helpers';
import { chooseStatus, openPartSheet } from './status-helpers';

test('Marking Printing works from the Print tab: plate grouping and part detail', async ({
	page
}) => {
	await ownerWithBuild(page);
	await page.getByRole('link', { name: 'Print', exact: true }).click();
	await expect(page).toHaveURL(/\/print$/);
	// The old "Ready to print" section is gone.
	await expect(page.getByTestId('ready-to-print')).toHaveCount(0);

	// Group by plate: each plate block has its own primary Start button, and the statuses in "more".
	await setGroupBy(page, 'plate');
	const startable = page
		.locator('section[id^="plate-"]')
		.filter({ has: page.locator('[data-testid="plate-status"][data-status="To print"]') });
	await expect(startable.first()).toBeVisible();
	const plateNo = ((await startable.first().getAttribute('id')) as string).replace('plate-', '');
	const first = plateBlock(page, plateNo);
	// The state is a plain word now, not a button.
	await expect(first.getByTestId('plate-status')).toHaveText('To print');
	await expect(first.getByTestId('plate-status')).not.toHaveAttribute('aria-haspopup', /.*/);
	await first.getByTestId('plate-start').click();
	await expect(first.getByTestId('plate-status')).toHaveAttribute('data-status', 'Printing');
	await expect(rows(page, 'Printing').first()).toBeVisible();
	// A plate on the printer offers Log result as its primary action instead of Start.
	await expect(first.getByTestId('plate-log-result')).toBeVisible();
	await expect(first.getByTestId('plate-start')).toHaveCount(0);

	await page.getByRole('link', { name: 'Overview' }).click();
	await expect(page.getByRole('heading', { name: 'Now printing' })).toBeVisible();
	await expect(page.getByTestId('now-card')).toContainText(`Plate ${plateNo}`);
	await expect(page.locator('.overall-top')).toContainText('printing');

	// Start a second plate from its "more" menu (Change status > Printing).
	await page.getByRole('link', { name: 'Print', exact: true }).click();
	await expect(startable.first()).toBeVisible();
	await chooseStatus(startable.first().getByTestId('plate-more'), 'Printing');
	await expect.poll(() => rows(page, 'Printing').count()).toBeGreaterThan(1);

	// Grouped by filament there is no plate heading: a part's sheet offers its plate too.
	await setGroupBy(page, 'role');
	const todo = rows(page, 'To print').first();
	const slug = (await todo.getAttribute('data-id')) as string;
	const sheet = await openPartSheet(page, slug);
	const plateBadge = sheet.getByTestId('plate-status');
	await expect(plateBadge).toHaveAccessibleName(/^Plate \d+ status: To print\. Change status$/);
	await chooseStatus(plateBadge, 'Printing');
	await expect(row(page, slug)).toHaveAttribute('data-s', 'Printing');
});
