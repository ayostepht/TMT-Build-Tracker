/**
 * A Moonraker printer can carry a small non-secret "profile" next to its other stored fields
 * (inside the same encrypted blob as the API key, under the key `profile`). It is how the app tells
 * a Snapmaker U1 from a generic Klipper printer without a new printer kind or a schema change: a
 * printer without it is exactly what it always was. Browser-safe, no Node imports.
 */
import type { PrinterKind } from './status.ts';

/** Key in the stored secrets (non-secret: shown back as an identifier). */
export const MOONRAKER_PROFILE_KEY = 'profile';

export const SNAPMAKER_U1 = 'snapmaker-u1';

/** Every profile value the API accepts (an empty string clears it). */
export const MOONRAKER_PROFILES: readonly string[] = [SNAPMAKER_U1];

/**
 * Ports to try when the printer has no port typed, in order. Generic Moonraker: 7125 only.
 * The U1 serves the web interface and proxies Moonraker on 80; whether 7125 also answers from
 * outside is not confirmed on stock firmware, so both are tried.
 */
export const PROFILE_PORTS: Record<string, readonly number[]> = { [SNAPMAKER_U1]: [80, 7125] };

/** The profile of a Moonraker printer (`null` for any other kind or an unknown value). */
export function moonrakerProfile(
	kind: PrinterKind,
	secrets: Record<string, string> | undefined | null
): string | null {
	if (kind !== 'moonraker') return null;
	const v = secrets?.[MOONRAKER_PROFILE_KEY];
	return typeof v === 'string' && MOONRAKER_PROFILES.includes(v) ? v : null;
}

/** Ports to dial when none is typed: the profile's list, else Moonraker's own 7125. */
export function defaultPorts(profile: string | null): readonly number[] {
	return (profile && PROFILE_PORTS[profile]) || [7125];
}

/** The catalog model a profile preselects. */
export const PROFILE_CATALOG_ID: Record<string, string> = { [SNAPMAKER_U1]: 'snapmaker-u1' };
