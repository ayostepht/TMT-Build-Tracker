/**
 * "Finished" build, the one definition the build lists share: handed off (or set to the `done`
 * phase by hand) and nothing left to print. A part that is Printing, Reprint or To print is not
 * Printed, so `printed >= total` already covers "no part on a printer". A build in `done` that
 * gets a part printed again (or an undo) is not finished any more and returns to the active lists.
 */
export function isFinishedBuild(b: { phase: string; printed: number; total: number }): boolean {
	return b.phase === 'done' && b.printed >= b.total;
}
