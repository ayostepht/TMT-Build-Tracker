import { describe, expect, it } from 'vitest';
import { isFinishedBuild } from './finished.ts';

describe('isFinishedBuild', () => {
	it('is finished when done and everything is printed', () => {
		expect(isFinishedBuild({ phase: 'done', printed: 33, total: 33 })).toBe(true);
	});
	it('is not finished while a part is left, printing or reprinted', () => {
		expect(isFinishedBuild({ phase: 'done', printed: 32, total: 33 })).toBe(false);
	});
	it('is not finished before the done phase, even at 100% printed', () => {
		for (const phase of ['setup', 'printing', 'assembly', 'handoff'])
			expect(isFinishedBuild({ phase, printed: 5, total: 5 })).toBe(false);
	});
	it('counts a done build with no parts as finished', () => {
		expect(isFinishedBuild({ phase: 'done', printed: 0, total: 0 })).toBe(true);
	});
});
