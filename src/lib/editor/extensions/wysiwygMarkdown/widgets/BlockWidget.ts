import { EditorView, WidgetType } from '@codemirror/view';
import { marked } from 'marked';
import { getAttachmentByPath, resolveAttachmentUrl } from '#lib/db/attachments';
import { setAttachmentImageSize } from '#lib/noteSyntax';
import { createAttachmentFileCard, createBrokenAttachmentCard } from '#lib/utils/attachmentCards';
import { isInlineImageMime } from '#lib/utils/attachmentTypes';
import { attachImageResizeHandles } from '#lib/utils/imageResize';

function requestRepair(element: HTMLElement, path: string) {
	element.dispatchEvent(
		new CustomEvent('my-notes:repair-attachment', { bubbles: true, detail: { path } })
	);
}

function addResizeHandle(
	image: HTMLImageElement,
	path: string,
	view: EditorView,
	container: HTMLElement,
	source: string
): HTMLElement {
	const wrapper = document.createElement('span');
	wrapper.className = 'attachment-image group relative inline-block max-w-full';
	image.replaceWith(wrapper);
	wrapper.appendChild(image);

	attachImageResizeHandles(image, wrapper, ({ width, height }) => {
		const start = view.posAtDOM(container);
		const current = view.state.doc.sliceString(start, start + source.length);
		const result = setAttachmentImageSize(current, path, { width, height, alt: image.alt });
		if (result.changes.length === 0) return;

		view.dispatch({
			changes: result.changes.map((change) => ({
				from: start + change.from,
				to: start + change.to,
				insert: change.insert
			}))
		});
	});

	return wrapper;
}

export class BlockWidget extends WidgetType {
	constructor(private source: string) {
		super();
	}

	eq(widget: WidgetType): boolean {
		if (widget instanceof BlockWidget) {
			return this.source === widget.source;
		}
		return false;
	}

	toDOM(view: EditorView): HTMLElement {
		const containerElement = document.createElement('div');
		containerElement.className = 'cm-renderBlock';

		const template = document.createElement('template');
		template.innerHTML = marked.parse(this.source) as string;

		for (const image of template.content.querySelectorAll('img')) {
			const src = image.getAttribute('src') ?? '';
			if (!src.startsWith('attachments/')) continue;
			const wrapper = addResizeHandle(image, src, view, containerElement, this.source);
			image.setAttribute(
				'src',
				'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
			);
			void getAttachmentByPath(src).then(async (attachment) => {
				if (!attachment) {
					const card = createBrokenAttachmentCard({
						path: src,
						kind: 'image',
						onReplace: (path) => requestRepair(card, path)
					});
					wrapper.replaceWith(card);
					return;
				}

				if (!isInlineImageMime(attachment.mime)) {
					wrapper.replaceWith(createAttachmentFileCard(src, attachment));
					return;
				}

				const url = await resolveAttachmentUrl(src);
				if (url) {
					image.src = url;
					return;
				}

				const card = createBrokenAttachmentCard({
					path: src,
					kind: 'image',
					onReplace: (path) => requestRepair(card, path)
				});
				wrapper.replaceWith(card);
			});
		}

		containerElement.appendChild(template.content);

		containerElement.onclick = ({ x, y }) => {
			view.dispatch({
				selection: {
					anchor: view.posAtCoords({ x, y }) || 0
				}
			});
		};

		return containerElement;
	}
}
