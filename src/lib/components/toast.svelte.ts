/** Tiny toast queue. Lives outside any one page so a toast survives the card that caused it disappearing. */
export interface ToastItem {
	id: number;
	text: string;
	/** 'error': a failure the maker must see (styled as bad, announced, stays long). */
	kind?: 'error';
	/**
	 * Optional action button (e.g. Undo). `run` may return `false` (or a failure sentence) when the
	 * action did not save: the toast then stays and says so instead of dismissing.
	 */
	action?: { label: string; run: () => Promise<boolean | string | void> | boolean | string | void };
}

/** How long a failure toast stays (ms) unless dismissed. */
export const ERROR_TOAST_MS = 30000;

class Toasts {
	items = $state<ToastItem[]>([]);
	#n = 0;
	#timers = new Map<number, ReturnType<typeof setTimeout>>();

	push(text: string, action?: ToastItem['action'], ms = 8000, kind?: ToastItem['kind']): number {
		const id = ++this.#n;
		this.items = [...this.items, { id, text, action, kind }];
		this.#arm(id, ms);
		return id;
	}
	/** A failure toast that stays until dismissed (or 30 s). The same sentence is shown once. */
	error(text: string, ms = ERROR_TOAST_MS): number {
		const same = this.items.find((t) => t.kind === 'error' && t.text === text && !t.action);
		if (same) {
			this.#arm(same.id, ms);
			return same.id;
		}
		return this.push(text, undefined, ms, 'error');
	}
	/** Turn an existing toast into a failure message that stays (a failed Undo keeps its button). */
	fail(id: number, text: string, ms = ERROR_TOAST_MS) {
		this.items = this.items.map((t) => (t.id === id ? { ...t, text, kind: 'error' } : t));
		this.#arm(id, ms);
	}
	dismiss(id: number) {
		clearTimeout(this.#timers.get(id));
		this.#timers.delete(id);
		this.items = this.items.filter((t) => t.id !== id);
	}
	#arm(id: number, ms: number) {
		clearTimeout(this.#timers.get(id));
		this.#timers.set(
			id,
			setTimeout(() => this.dismiss(id), ms)
		);
	}
}

export const toasts = new Toasts();
