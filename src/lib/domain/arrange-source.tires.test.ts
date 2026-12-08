/**
 * The tires on a kit-pack install (the footprint's `copies` is ONE print, 8) and on a seed install (the kit
 * total, 16): where the kit's plate says how often it is printed, both plan the same 16 tires and 901 g
 * (`arrangeFromSource`: a whole plate keeps the source's runs and its grams per run are shared out).
 * Where the kit's plate prints once ("all 16 on one plate") a kit-pack footprint alone still lays out its 8;
 * planner 4 hands the arranger the kit total as well (`ArrangePart.kitTotal`, see
 * `arrange.kit-total.test.ts` and `builds/tires-kit-total.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import type { ArrangeInput, ArrangePart, ArrangeRole } from './arrange.ts';
import { arrangeFromSource } from './arrange-source.ts';

const roles: ArrangeRole[] = [{ key: 'tire', name: 'Tire', material: 'TPU 95A', tpu: true }];
const printer = { bedX: 256, bedY: 256, margin: 1, spacing: 8, mmSlots: 1 };

const tires = (copies: number): ArrangePart => ({
	slug: 'tires',
	name: 'Tires',
	role: 'tire',
	units: 1,
	grams: 901,
	footprint: {
		slug: 'tires',
		unitsPerPlate: 1,
		pieces: [{ name: 'tires', w: 85.7, d: 60.5, h: 122.7, copies }]
	}
});

const plan = (copies: number, runs: number) => {
	const input: ArrangeInput = { parts: [tires(copies)], roles, printer, unsized: [] };
	const r = arrangeFromSource(input, [
		{ number: 23, name: 'TPU 95A Tires', runs, parts: ['tires'] }
	]);
	const printed = r.plates.reduce((n, p) => n + p.items.length * p.runs, 0);
	const grams = r.plates.reduce(
		(g, p) => g + Object.values(p.estGrams).reduce((a, b) => a + b, 0) * p.runs,
		0
	);
	return { plates: r.plates, printed, grams: Math.round(grams) };
};

describe('tires: kit-pack footprint (8 per print) and seed footprint (16) plan the same kit', () => {
	it('the kit plate prints twice: 16 tires and 901 g either way', () => {
		const seed = plan(16, 2);
		const pack = plan(8, 2);
		expect(seed.printed).toBe(16);
		expect(pack.printed).toBe(16);
		expect(seed.grams).toBe(901);
		expect(pack.grams).toBe(901);
		// a kit-pack plate holds one print and is printed twice; the seed splits 16 over two plates of one run
		expect(pack.plates.map((p) => [p.items.length, p.runs])).toEqual([[8, 2]]);
		expect(seed.plates.map((p) => [p.items.length, p.runs])).toEqual([
			[8, 1],
			[8, 1]
		]);
	});
});
