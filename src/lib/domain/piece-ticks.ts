import type { BuildView } from './types.ts';

/**
 * The part's CURRENT ticks with one piece set to `on`: what a single-piece tick sends, merged on the
 * server inside the build lock so two quick ticks (or two devices) never overwrite each other.
 */
export function mergePieceTick(
	view: Pick<BuildView, 'state'>,
	slug: string,
	index: number,
	on: boolean
): Record<string, boolean> {
	return { ...view.state[slug]?.comps, [String(index)]: on };
}
