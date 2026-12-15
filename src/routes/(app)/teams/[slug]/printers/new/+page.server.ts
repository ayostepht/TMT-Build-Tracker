import { isPublicMode } from '#lib/server/config.ts';
import type { PageServerLoad } from './$types';

/** `parent()` runs the chapter layout first (404 for a non-member). The API refuses a viewer's add itself. */
export const load: PageServerLoad = async ({ parent }) => {
	const { team, canEdit } = await parent();
	return {
		team: { id: team.id, slug: team.slug, name: team.name },
		canEdit,
		hosted: isPublicMode()
	};
};
