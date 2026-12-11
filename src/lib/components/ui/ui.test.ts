import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import InfoTip from './InfoTip.svelte';
import IconStat from './IconStat.svelte';
import Icon from './Icon.svelte';

// The test project runs in node (no DOM library installed), so these render to HTML on the server.
// Click / Esc / click-outside behaviour is covered by e2e where a screen uses an InfoTip.

describe('InfoTip', () => {
	it('renders a labelled button wired to a tooltip bubble that holds the text', () => {
		const { body } = render(InfoTip, {
			props: { label: 'About logging a result', text: 'Pick one.' }
		});
		expect(body).toMatch(/<button[^>]*type="button"/);
		expect(body).toContain('aria-label="About logging a result"');
		expect(body).toContain('aria-expanded="false"');
		const id = /aria-controls="([^"]+)"/.exec(body)?.[1];
		expect(id).toBeTruthy();
		expect(body).toContain(`aria-describedby="${id}"`);
		// The bubble stays in the DOM while closed (sr-only clip, not display:none).
		expect(body).toMatch(new RegExp(`id="${id}"[^>]*role="tooltip"`));
		expect(body).toContain('Pick one.');
		expect(body).not.toContain('ds-infotip-open');
		expect(body).toContain('aria-hidden="true"');
	});
});

describe('IconStat', () => {
	it('has the label as screen-reader text, the value, and a hidden icon', () => {
		const { body } = render(IconStat, {
			props: { icon: 'layers', label: 'Layer', value: '168/400' }
		});
		expect(body).toContain('<span class="sr-only">Layer</span>');
		expect(body).toContain('168/400');
		expect(body).toContain('title="Layer"');
		expect(body).toMatch(/<svg[^>]*aria-hidden="true"/);
	});
});

describe('Icon', () => {
	it('is always aria-hidden and honours size', () => {
		const { body } = render(Icon, { props: { name: 'nozzle', size: 20 } });
		expect(body).toMatch(/<svg[^>]*aria-hidden="true"/);
		expect(body).toContain('width="20"');
		expect(body).toContain('stroke="currentColor"');
	});
});
