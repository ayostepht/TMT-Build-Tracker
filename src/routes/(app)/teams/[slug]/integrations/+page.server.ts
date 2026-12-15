import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageServerLoad } from './$types';

/**
 * Integrations became part of the Printers tab. `parent()` runs the chapter layout first, so a
 * non-member gets the same 404 as on any chapter page and never learns the chapter exists.
 */
export const load: PageServerLoad = async ({ params, parent }) => {
	await parent();
	const to = resolve('/(app)/teams/[slug]/printers', { slug: params.slug });
	if (to) redirect(308, to);
	// Never reached. It keeps this load typed for the old page component until that file is deleted.
	return { hosted: false };
};
