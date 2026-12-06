export function attachmentFilename(path: string): string {
	return decodeURIComponent(path.split('/').pop() || 'attachment');
}

interface BrokenAttachmentOptions {
	path: string;
	kind: 'image' | 'file';
	onReplace?: (path: string) => void;
}

/** Builds the broken-file card used by previews and editor widgets. */
export function createBrokenAttachmentCard({
	path,
	kind,
	onReplace
}: BrokenAttachmentOptions): HTMLElement {
	const card = document.createElement('span');
	card.className =
		'attachment-broken not-prose my-2 inline-flex max-w-full flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50/70 px-3 py-2 text-left dark:border-red-900/70 dark:bg-red-950/30';

	const badge = document.createElement('span');
	badge.className =
		'grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-red-100 text-[9px] font-semibold tracking-wide text-red-600 dark:bg-red-950/60 dark:text-red-300';
	badge.textContent = kind === 'image' ? 'IMG' : 'FILE';

	const body = document.createElement('span');
	body.className = 'flex min-w-0 flex-1 flex-col';

	const title = document.createElement('span');
	title.className = 'truncate text-sm font-medium text-red-700 dark:text-red-300';
	title.textContent = `Missing ${kind === 'image' ? 'image' : 'attachment'} · ${attachmentFilename(path)}`;

	const meta = document.createElement('span');
	meta.className = 'text-[11px] text-red-500 dark:text-red-400';
	meta.textContent = 'The file is not stored in this browser.';
	body.append(title, meta);
	card.append(badge, body);

	if (onReplace) {
		const button = document.createElement('button');
		button.type = 'button';
		button.className =
			'shrink-0 rounded-lg border border-red-300 px-2.5 py-1 text-[11px] font-semibold text-red-700 transition hover:bg-red-100 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950';
		button.textContent = 'Replace';
		button.setAttribute('aria-label', `Replace missing ${kind} ${attachmentFilename(path)}`);
		button.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			onReplace(path);
		});
		card.append(button);
	}

	return card;
}
