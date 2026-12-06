import { WidgetType } from '@codemirror/view';
import { resolveAttachmentUrl } from '#lib/db/attachments';
import { createBrokenAttachmentCard } from '#lib/utils/attachmentCards';

function requestRepair(element: HTMLElement, path: string) {
	element.dispatchEvent(
		new CustomEvent('my-notes:repair-attachment', { bubbles: true, detail: { path } })
	);
}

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
		const host = document.createElement('span');
		host.className = 'inline';

		const link = document.createElement('a');
		link.textContent = this.text;
		link.href = this.url;
		link.target = '_blank';
		link.rel = 'noopener noreferrer';
		link.className = 'cursor-pointer font-sans text-blue-600 underline';
		host.appendChild(link);

		if (this.url.startsWith('attachments/')) {
			link.href = '#';
			void resolveAttachmentUrl(this.url).then((url) => {
				if (url) {
					link.href = url;
					return;
				}

				const card = createBrokenAttachmentCard({
					path: this.url,
					kind: 'file',
					onReplace: (path) => requestRepair(card, path)
				});
				host.replaceChildren(card);
			});
		}

		return host;
	}
}
