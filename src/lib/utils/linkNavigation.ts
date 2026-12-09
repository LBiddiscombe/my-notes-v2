import { goto } from '$app/navigation';
import { isInternalHref } from './linkTargets';

/** Follow an app route in the current tab with client-side navigation. */
export function openInternalLink(href: string): void {
	if (!isInternalHref(href)) return;

	// Markdown links are runtime pathnames, so they cannot be statically resolved.
	// eslint-disable-next-line svelte/no-navigation-without-resolve
	void goto(href).catch(() => window.location.assign(href));
}

/**
 * Follow an app route in the current tab with client-side navigation.
 * Returns true when the click was handled.
 */
export function followInternalLink(event: MouseEvent, href: string): boolean {
	if (!isInternalHref(href) || event.defaultPrevented || event.button !== 0) return false;
	if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;

	event.preventDefault();
	openInternalLink(href);
	return true;
}
