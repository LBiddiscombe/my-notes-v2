import { EditorView, WidgetType } from '@codemirror/view';
import { marked } from 'marked';
import { resolveAttachmentUrl } from '#lib/db/attachments';
import { replaceAttachmentImageWidth } from '#lib/utils/markdownImages';

function addResizeHandle(
	image: HTMLImageElement,
	path: string,
	view: EditorView,
	container: HTMLElement,
	source: string
) {
	const wrapper = document.createElement('span');
	wrapper.className = 'attachment-image group relative inline-block max-w-full';
	image.replaceWith(wrapper);
	wrapper.appendChild(image);

	const handle = document.createElement('button');
	handle.type = 'button';
	handle.className = 'attachment-resize';
	handle.setAttribute('aria-label', 'Resize image');
	wrapper.appendChild(handle);

	let resizing = false;
	let startX = 0;
	let startWidth = 0;

	handle.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		event.stopPropagation();
		resizing = true;
		startX = event.clientX;
		startWidth = image.getBoundingClientRect().width;
		handle.setPointerCapture(event.pointerId);
	});

	handle.addEventListener('pointermove', (event) => {
		if (!resizing) return;
		event.preventDefault();
		event.stopPropagation();
		const width = Math.max(120, Math.min(1400, Math.round(startWidth + event.clientX - startX)));
		image.style.width = `${width}px`;
	});

	handle.addEventListener('pointerup', (event) => {
		if (!resizing) return;
		resizing = false;
		event.preventDefault();
		event.stopPropagation();
		if (handle.hasPointerCapture(event.pointerId)) {
			handle.releasePointerCapture(event.pointerId);
		}

		const width = Math.round(image.getBoundingClientRect().width);
		const start = view.posAtDOM(container);
		const current = view.state.doc.sliceString(start, start + source.length);
		const next = replaceAttachmentImageWidth(current, path, width, image.alt);
		if (next !== current) {
			view.dispatch({
				changes: { from: start, to: start + current.length, insert: next }
			});
		}
	});

	handle.addEventListener('click', (event) => {
		event.preventDefault();
		event.stopPropagation();
	});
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
			addResizeHandle(image, src, view, containerElement, this.source);
			image.setAttribute(
				'src',
				'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
			);
			void resolveAttachmentUrl(src).then((url) => {
				if (url) image.src = url;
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
