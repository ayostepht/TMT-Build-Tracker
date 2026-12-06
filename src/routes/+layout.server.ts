import { maxThreeMfBytes } from '#lib/server/config.ts';
import type { LayoutServerLoad } from './$types';

/** The largest 3MF the server takes, so the browser can slim a bigger sliced file before uploading it. Public value only. */
export const load: LayoutServerLoad = () => ({
	maxThreeMfBytes: maxThreeMfBytes()
});
