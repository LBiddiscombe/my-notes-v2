import { WidgetType } from '@codemirror/view';
import { resolveAttachmentUrl } from '#lib/db/attachments';

export class LinkWidget extends WidgetType {
	constructor(
		private text: string,
		private url: string
	) {
		super();
	}

	eq(widget: WidgetType): boolean {
		if (widget instanceof LinkWidget) {
			return this.text === widget.text && this.url === widget.url;
		}
		return false;
	}

	toDOM(): HTMLElement {
		const link = document.createElement('a');
		link.textContent = this.text;
		link.href = this.url;
		link.target = '_blank';
		link.rel = 'noopener noreferrer';
		link.className = 'cursor-pointer font-sans text-blue-600 underline';

		if (this.url.startsWith('attachments/')) {
			link.href = '#';
			void resolveAttachmentUrl(this.url).then((url) => {
				if (url) {
					link.href = url;
				} else {
					link.classList.add('opacity-50');
				}
			});
		}

		return link;
	}
}
