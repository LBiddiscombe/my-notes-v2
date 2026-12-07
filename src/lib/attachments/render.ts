import { getAttachmentByPath, resolveAttachmentUrl } from '#lib/db/attachments';
import type { Attachment } from '#lib/types';
import { createAttachmentFileCard, createBrokenAttachmentCard } from '#lib/utils/attachmentCards';
import { canOpenAttachmentMime, isInlineImageMime } from '#lib/utils/attachmentTypes';
import { attachImageResizeHandles } from '#lib/utils/imageResize';

export const TRANSPARENT_IMAGE =
	'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

export type AttachmentRenderMode = 'card' | 'link';

export interface RenderAttachmentOptions {
	kind: 'image' | 'file';
	/** Render a file as a card (default) or as its original link. */
	mode?: AttachmentRenderMode;
	alt?: string;
	label?: string;
	width?: number;
	height?: number;
	onReplace?: (path: string) => void;
	onResize?: (size: { width: number; height: number }) => void;
}

/**
 * A stable wrapper for one attachment reference. It is returned immediately and
 * filled with the image, file card or broken card once the attachment resolves.
 */
export function renderAttachment(path: string, options: RenderAttachmentOptions): HTMLElement {
	const wrapper = document.createElement('span');
	wrapper.className = options.mode === 'link' ? 'attachment-render inline' : 'attachment-render';

	void hydrateAttachment(wrapper, path, options);
	return wrapper;
}

async function hydrateAttachment(
	wrapper: HTMLElement,
	path: string,
	options: RenderAttachmentOptions
): Promise<void> {
	const attachment = await getAttachmentByPath(path);

	if (!attachment) {
		showBroken(wrapper, path, options.kind, options.onReplace);
		return;
	}

	if (options.kind === 'image') {
		if (!isInlineImageMime(attachment.mime)) {
			wrapper.replaceChildren(createAttachmentFileCard(path, attachment));
			return;
		}

		await showImage(wrapper, path, options);
		return;
	}

	if (options.mode === 'link') {
		await showLink(wrapper, path, attachment, options);
		return;
	}

	wrapper.replaceChildren(createAttachmentFileCard(path, attachment));
}

async function showImage(
	wrapper: HTMLElement,
	path: string,
	options: RenderAttachmentOptions
): Promise<void> {
	const imageWrapper = document.createElement('span');
	imageWrapper.className = 'attachment-image group relative inline-block max-w-full';

	const image = document.createElement('img');
	image.alt = options.alt ?? '';
	image.src = TRANSPARENT_IMAGE;
	if (options.width !== undefined && options.width > 0) {
		image.setAttribute('width', String(options.width));
	}
	if (options.height !== undefined && options.height > 0) {
		image.setAttribute('height', String(options.height));
	}

	imageWrapper.append(image);
	wrapper.replaceChildren(imageWrapper);

	if (options.onResize) attachImageResizeHandles(image, imageWrapper, options.onResize);

	const url = await resolveAttachmentUrl(path);
	if (url) {
		image.src = url;
		return;
	}

	showBroken(wrapper, path, 'image', options.onReplace);
}

async function showLink(
	wrapper: HTMLElement,
	path: string,
	attachment: Pick<Attachment, 'filename' | 'mime' | 'size'>,
	options: RenderAttachmentOptions
): Promise<void> {
	if (!canOpenAttachmentMime(attachment.mime)) {
		wrapper.replaceChildren(createAttachmentFileCard(path, attachment));
		return;
	}

	const url = await resolveAttachmentUrl(path);
	if (!url) {
		showBroken(wrapper, path, 'file', options.onReplace);
		return;
	}

	const link = document.createElement('a');
	link.textContent = options.label ?? attachment.filename;
	link.href = url;
	link.target = '_blank';
	link.rel = 'noopener noreferrer';
	link.className = 'cursor-pointer font-sans text-blue-600 underline';
	wrapper.replaceChildren(link);
}

function showBroken(
	wrapper: HTMLElement,
	path: string,
	kind: 'image' | 'file',
	onReplace?: (path: string) => void
): void {
	wrapper.replaceChildren(createBrokenAttachmentCard({ path, kind, onReplace }));
}
