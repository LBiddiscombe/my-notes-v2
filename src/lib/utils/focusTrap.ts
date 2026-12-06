const FOCUSABLE_SELECTOR = [
	'a[href]',
	'button:not([disabled])',
	'input:not([disabled]):not([type="hidden"])',
	'select:not([disabled])',
	'textarea:not([disabled])',
	'[tabindex]:not([tabindex="-1"])'
].join(',');

function focusableElements(node: HTMLElement): HTMLElement[] {
	return [...node.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
		(element) =>
			element.getAttribute('aria-hidden') !== 'true' && element.getClientRects().length > 0
	);
}

/**
 * Keeps Tab focus inside a modal dialog and returns focus to the opener when it closes.
 * Dialogs remain responsible for their own Escape handling and initial input focus.
 */
export function focusTrap(node: HTMLElement) {
	const previouslyFocused =
		document.activeElement instanceof HTMLElement ? document.activeElement : null;

	function handleKeydown(event: KeyboardEvent) {
		if (event.key !== 'Tab') return;

		const focusable = focusableElements(node);
		if (focusable.length === 0) {
			event.preventDefault();
			node.focus();
			return;
		}

		const first = focusable[0];
		const last = focusable[focusable.length - 1];
		const active = document.activeElement;

		if (event.shiftKey) {
			if (active === first || !node.contains(active)) {
				event.preventDefault();
				last.focus();
			}
			return;
		}

		if (active === last || !node.contains(active)) {
			event.preventDefault();
			first.focus();
		}
	}

	node.addEventListener('keydown', handleKeydown);

	return {
		destroy() {
			node.removeEventListener('keydown', handleKeydown);
			if (previouslyFocused?.isConnected) previouslyFocused.focus();
		}
	};
}
