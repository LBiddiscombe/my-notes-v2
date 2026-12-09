import { EditorView, WidgetType } from '@codemirror/view';
import { parseAttachmentReference } from '#lib/attachments/reference';
import { renderAttachment } from '#lib/attachments/render';
import { setAttachmentImageSize } from '#lib/noteSyntax';
import { renderMarkdownHtml } from '#lib/utils/markdownHtml';

function requestRepair(element: HTMLElement, path: string) {
	element.dispatchEvent(
		new CustomEvent('my-notes:repair-attachment', { bubbles: true, detail: { path } })
	);
}

export class BlockWidget extends WidgetType {
	constructor(
		private source: string,
		private options: { preserveBlankLines?: boolean } = {}
	) {
		super();
	}

	eq(widget: WidgetType): boolean {
		if (widget instanceof BlockWidget) {
			return (
				this.source === widget.source &&
				this.options.preserveBlankLines === widget.options.preserveBlankLines
			);
		}
		return false;
	}

	toDOM(view: EditorView): HTMLElement {
		const containerElement = document.createElement('div');
		containerElement.className = 'cm-renderBlock';
		const source = this.source;

		containerElement.onclick = ({ x, y }) => {
			view.dispatch({
				selection: {
					anchor: view.posAtCoords({ x, y }) || 0
				}
			});
		};

		void renderMarkdownHtml(source, {
			preserveBlankLines: this.options.preserveBlankLines
		}).then((html) => {
			const template = document.createElement('template');
			template.innerHTML = html;

			for (const image of template.content.querySelectorAll('img')) {
				const src = image.getAttribute('src') ?? '';
				if (!parseAttachmentReference(src)) continue;

				const width = Number(image.getAttribute('width')) || undefined;
				const height = Number(image.getAttribute('height')) || undefined;
				const rendered = renderAttachment(src, {
					kind: 'image',
					alt: image.alt,
					width,
					height,
					onReplace: (path) => requestRepair(rendered, path),
					onResize: ({ width, height }) => {
						const start = view.posAtDOM(containerElement);
						const current = view.state.doc.sliceString(start, start + source.length);
						const result = setAttachmentImageSize(current, src, {
							width,
							height,
							alt: image.alt
						});
						if (result.changes.length === 0) return;

						view.dispatch({
							changes: result.changes.map((change) => ({
								from: start + change.from,
								to: start + change.to,
								insert: change.insert
							}))
						});
					}
				});

				image.replaceWith(rendered);
			}

			containerElement.appendChild(template.content);
			view.requestMeasure();
		});

		return containerElement;
	}
}
