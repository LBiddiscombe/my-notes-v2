import { WidgetType } from '@codemirror/view';
import { isAttachmentPath } from '#lib/attachments/reference';
import { renderAttachment } from '#lib/attachments/render';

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

		if (isAttachmentPath(this.url)) {
			host.appendChild(
				renderAttachment(this.url, {
					kind: 'file',
					mode: 'link',
					label: this.text,
					onReplace: (path) => requestRepair(host, path)
				})
			);
			return host;
		}

		const link = document.createElement('a');
		link.textContent = this.text;
		link.href = this.url;
		link.target = '_blank';
		link.rel = 'noopener noreferrer';
		link.className = 'cursor-pointer font-sans text-blue-600 underline';
		host.appendChild(link);

		return host;
	}
}
