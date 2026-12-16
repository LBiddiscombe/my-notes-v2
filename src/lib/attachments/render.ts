import { getAttachmentByPath, resolveAttachmentUrl } from '#lib/db/attachments';
import { getWhiteboard } from '#lib/db/whiteboards';
import { attachmentId } from '#lib/attachments/path';
import { createAttachmentFileCard, createBrokenAttachmentCard } from '#lib/utils/attachmentCards';
import { isInlineImageMime } from '#lib/utils/attachmentTypes';
import type { ImageAlignment, ImagePresentation } from '#lib/utils/imagePresentation';
import {
	applyImagePresentation,
	applyLegacyImageSize,
	attachImagePresentationControl,
	DEFAULT_IMAGE_PRESENTATION
} from '#lib/utils/imagePresentation';

export const TRANSPARENT_IMAGE =
	'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

export interface RenderAttachmentOptions {
	kind: 'image' | 'file';
	alt?: string;
	/** Legacy pixel sizing on an `<img width height>` tag. */
	width?: number;
	height?: number;
	/** Legacy `data-align` on an `<img>` tag. */
	align?: ImageAlignment;
	presentation?: ImagePresentation;
	onReplace?: (path: string) => void;
	onPresentation?: (presentation: ImagePresentation) => void;
	onOpenWhiteboard?: (path: string) => void;
}

interface RegisteredAttachmentRender {
	path: string;
	options: RenderAttachmentOptions;
}

const attachmentRenders = new Map<HTMLElement, RegisteredAttachmentRender>();
const hydrationTokens = new WeakMap<HTMLElement, number>();

/** Re-resolves previews for one Attachment after its content changes. */
export function refreshAttachmentRenders(id: string): void {
	for (const [wrapper, render] of attachmentRenders) {
		if (!wrapper.isConnected) {
			attachmentRenders.delete(wrapper);
			continue;
		}
		if (attachmentId(render.path) === id) {
			void hydrateAttachment(wrapper, render.path, render.options);
		}
	}
}

function resolvePresentation(options: RenderAttachmentOptions): ImagePresentation {
	const base = options.presentation ?? DEFAULT_IMAGE_PRESENTATION;
	return {
		width: options.width || options.height ? 'actual' : base.width,
		align: options.align ?? base.align
	};
}

/**
 * A stable wrapper for one attachment reference. It is returned immediately and
 * filled with the image, file card or broken card once the attachment resolves.
 */
export function renderAttachment(path: string, options: RenderAttachmentOptions): HTMLElement {
	const wrapper = document.createElement('span');
	wrapper.className = 'attachment-render';
	if (options.kind === 'image') applyImagePresentation(wrapper, resolvePresentation(options));
	attachmentRenders.set(wrapper, { path, options });

	void hydrateAttachment(wrapper, path, options);
	return wrapper;
}

async function hydrateAttachment(
	wrapper: HTMLElement,
	path: string,
	options: RenderAttachmentOptions
): Promise<void> {
	const token = (hydrationTokens.get(wrapper) ?? 0) + 1;
	hydrationTokens.set(wrapper, token);
	const isCurrent = () => hydrationTokens.get(wrapper) === token;

	const attachment = await getAttachmentByPath(path);
	if (!isCurrent()) return;

	if (!attachment) {
		showBroken(wrapper, path, options.kind, options.onReplace);
		return;
	}

	if (options.kind === 'image') {
		if (!isInlineImageMime(attachment.mime)) {
			wrapper.replaceChildren(createAttachmentFileCard(path, attachment));
			return;
		}

		const whiteboard = options.onOpenWhiteboard ? await getWhiteboard(attachment.id) : undefined;
		if (!isCurrent()) return;

		await showImage(
			wrapper,
			path,
			options,
			whiteboard && options.onOpenWhiteboard ? () => options.onOpenWhiteboard?.(path) : undefined,
			isCurrent
		);
		return;
	}

	wrapper.replaceChildren(createAttachmentFileCard(path, attachment));
}

async function showImage(
	wrapper: HTMLElement,
	path: string,
	options: RenderAttachmentOptions,
	onOpen?: () => void,
	isCurrent: () => boolean = () => true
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

	if (onOpen) {
		imageWrapper.classList.add('cursor-pointer');
		image.title = 'Edit whiteboard';
		image.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			onOpen();
		});
	}

	imageWrapper.append(image);
	wrapper.replaceChildren(imageWrapper);

	if (options.width || options.height) {
		applyLegacyImageSize(imageWrapper, image, options.width, options.height);
	}
	if (options.onPresentation) {
		attachImagePresentationControl(
			imageWrapper,
			wrapper,
			resolvePresentation(options),
			options.onPresentation
		);
	}

	const url = await resolveAttachmentUrl(path);
	if (!isCurrent()) return;
	if (url) {
		image.src = url;
		return;
	}

	showBroken(wrapper, path, 'image', options.onReplace);
}

function showBroken(
	wrapper: HTMLElement,
	path: string,
	kind: 'image' | 'file',
	onReplace?: (path: string) => void
): void {
	wrapper.replaceChildren(createBrokenAttachmentCard({ path, kind, onReplace }));
}
