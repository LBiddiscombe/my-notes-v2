import { WidgetType, type EditorView } from '@codemirror/view';
import { isAttachmentPath } from '#lib/attachments/reference';
import { renderAttachment } from '#lib/attachments/render';
import { followInternalLink } from '#lib/utils/linkNavigation';
import { applyExternalLinkTarget } from '#lib/utils/linkTargets';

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

	toDOM(view: EditorView): HTMLElement {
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
		link.className = 'md-link cursor-pointer';
		applyExternalLinkTarget(link);
		link.addEventListener('click', (event) => {
			// Modifier-click keeps the usual navigation behaviour. A plain click
			// edits: reveal the raw link and put the caret inside it.
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
				followInternalLink(event, this.url);
				return;
			}

			event.preventDefault();
			const pos = view.posAtDOM(host);
			if (pos < 0) return;

			view.dispatch({ selection: { anchor: pos } });
			view.focus();
		});
		host.appendChild(link);

		return host;
	}
}
