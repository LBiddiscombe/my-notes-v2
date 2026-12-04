import { EditorView, WidgetType } from '@codemirror/view';
import { marked } from 'marked';
import { resolveAttachmentUrl } from '#lib/db/attachments';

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
