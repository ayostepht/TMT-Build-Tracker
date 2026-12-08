import { describe, expect, it } from 'vitest';
import { mergePieceTick } from './piece-ticks.ts';

describe('mergePieceTick', () => {
	it('sets one piece on top of the current ticks, never replacing the others', () => {
		const view = { state: { h: { comps: { '0': true, '2': true } } } } as never;
		expect(mergePieceTick(view, 'h', 8, true)).toEqual({ '0': true, '2': true, '8': true });
		expect(mergePieceTick(view, 'h', 0, false)).toEqual({ '0': false, '2': true });
		expect(mergePieceTick({ state: {} } as never, 'h', 1, true)).toEqual({ '1': true });
	});
});
