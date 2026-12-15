import { isPublicMode } from '#lib/server/config.ts';
import type { PageServerLoad } from './$types';

/**
 * The chapter layout (run first by `parent()`) already answers 404 for a non-member and gives the
 * team and the role. `hosted` is known before anything loads, so the Spoolman line never flashes.
 */
export const load: PageServerLoad = async ({ parent }) => {
	const { team, canEdit } = await parent();
	return {
		team: { id: team.id, slug: team.slug, name: team.name },
		canEdit,
		hosted: isPublicMode()
	};
};
