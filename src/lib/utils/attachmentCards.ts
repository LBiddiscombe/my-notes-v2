import { formatFileSize, resolveAttachmentUrl } from '#lib/db/attachments';
import type { Attachment } from '#lib/types';
import { canOpenAttachmentMime } from '#lib/utils/attachmentTypes';

export function attachmentFilename(path: string): string {
	return decodeURIComponent(path.split('/').pop() || 'attachment');
}

/** Builds the compact file card used for stored attachments in previews and the editor. */
export function createAttachmentFileCard(
	path: string,
	attachment: Pick<Attachment, 'filename' | 'mime' | 'size'>
): HTMLElement {
	const card = document.createElement('span');
	card.className =
		'attachment-file not-prose my-2 inline-flex max-w-full items-center gap-3 rounded-xl border border-stone-200 bg-white/70 px-3 py-2 text-left dark:border-stone-800 dark:bg-stone-900/50';

	const extension = attachment.filename.split('.').pop()?.toUpperCase().slice(0, 4) ?? 'FILE';
	const icon = document.createElement('span');
	icon.className =
		'grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-stone-100 text-[9px] font-semibold tracking-wide text-stone-500 dark:bg-stone-800 dark:text-stone-400';
	icon.textContent = extension;

	const body = document.createElement('span');
	body.className = 'flex min-w-0 flex-col text-left';

	const name = document.createElement('span');
	name.className = 'truncate text-sm font-medium text-stone-700 dark:text-stone-200';
	name.textContent = attachment.filename;

	const meta = document.createElement('span');
	meta.className = 'text-[11px] text-stone-400 dark:text-stone-500';
	meta.textContent = `${attachment.mime} · ${formatFileSize(attachment.size)}`;
	body.append(name, meta);

	const canOpen = canOpenAttachmentMime(attachment.mime);
	if (canOpen) {
		const link = document.createElement('a');
		link.className = 'flex min-w-0 items-center gap-3';
		link.href = '#';
		link.target = '_blank';
		link.rel = 'noopener noreferrer';
		link.append(icon, body);
		card.append(link);

		void resolveAttachmentUrl(path).then((url) => {
			if (url) link.href = url;
		});
		return card;
	}

	const download = document.createElement('a');
	download.className =
		'attachment-download-only flex min-w-0 items-center gap-3 text-stone-700 dark:text-stone-200';
	download.href = '#';
	download.download = attachment.filename;
	download.setAttribute(
		'aria-label',
		`Download ${attachment.filename} (this file type is not opened in the browser)`
	);

	const hint = document.createElement('span');
	hint.className = 'text-[11px] font-medium text-amber-600 dark:text-amber-300';
	hint.textContent = 'Download only';
	body.append(hint);
	download.append(icon, body);
	card.append(download);

	void resolveAttachmentUrl(path).then((url) => {
		if (url) download.href = url;
	});

	return card;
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
