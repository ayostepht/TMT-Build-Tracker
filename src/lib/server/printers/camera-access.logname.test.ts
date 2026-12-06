import { describe, expect, it } from 'vitest';
import { logName } from './camera-access';

describe('logName', () => {
	it('replaces C0, DEL, C1 controls and line/paragraph separators', () => {
		const bad = [
			'\n',
			'\r',
			'\u0000',
			'\u001f',
			'\u007f',
			'\u0080',
			'\u0085',
			'\u009f',
			String.fromCharCode(0x2028),
			String.fromCharCode(0x2029)
		];
		for (const c of bad) expect(logName(`a${c}b`), JSON.stringify(c)).toBe('a b');
	});
	it('keeps ordinary and non-Latin names, and caps the length', () => {
		expect(logName('Bench U1 é 打印机')).toBe('Bench U1 é 打印机');
		expect(logName('x'.repeat(200))).toHaveLength(80);
	});
});
