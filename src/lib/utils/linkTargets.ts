/** Links that leave the app and should open in a new tab. */
export function isExternalHref(href: string): boolean {
	return /^(?:https?:)?\/\//i.test(href);
}

/** App routes such as `/notes/foo` and `/journal/2026-12-07`. */
export function isInternalHref(href: string): boolean {
	return href.startsWith('/') && !href.startsWith('//');
}

/** Keep external links and document links in a new tab; app routes stay put. */
export function applyExternalLinkTarget(link: HTMLAnchorElement): void {
	const href = link.getAttribute('href') ?? '';
	if (!isExternalHref(href)) return;

	link.target = '_blank';
	link.rel = 'noopener noreferrer';
}
