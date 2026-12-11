/** Links that leave the app and should open in a new tab. */
export function isExternalHref(href: string): boolean {
	return /^(?:https?:)?\/\//i.test(href);
}

/** App routes such as `/notes/foo` and `/journal/2026-12-07`. */
export function isInternalHref(href: string): boolean {
	return href.startsWith('/') && !href.startsWith('//');
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Expands the GFM bare autolinks that marked already normalises. */
export function autolinkHref(value: string): string {
	if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
	if (/^www\./i.test(value)) return `http://${value}`;
	if (EMAIL_RE.test(value)) return `mailto:${value}`;
	return value;
}

/** Keep external links and document links in a new tab; app routes stay put. */
export function applyExternalLinkTarget(link: HTMLAnchorElement): void {
	const href = link.getAttribute('href') ?? '';
	if (!isExternalHref(href)) return;

	link.target = '_blank';
	link.rel = 'noopener noreferrer';
}
