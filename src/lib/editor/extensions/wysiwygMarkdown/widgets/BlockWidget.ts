import { EditorView, WidgetType } from '@codemirror/view';
import { parseAttachmentReference } from '#lib/attachments/reference';
import { renderAttachment } from '#lib/attachments/render';
import { setAttachmentImagePresentation } from '#lib/noteSyntax';
import type { ImageAlignment, ImagePresentation } from '#lib/utils/imagePresentation';
import { parseImagePresentation } from '#lib/utils/imagePresentation';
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
				const attachment = parseAttachmentReference(src);
				if (!attachment) continue;

				const path = attachment.path;
				const presentation = parseImagePresentation(src);
				const width = Number(image.getAttribute('width')) || undefined;
				const height = Number(image.getAttribute('height')) || undefined;
				const align = (image.dataset.align as ImageAlignment | undefined) ?? presentation.align;
				const canEditPresentation = /^\s*!\[/.test(source);
				const rendered = renderAttachment(path, {
					kind: 'image',
					alt: image.alt,
					width,
					height,
					align,
					presentation,
					onReplace: (path) => requestRepair(rendered, path),
					onPresentation: canEditPresentation
						? (next: ImagePresentation) => {
								const start = view.posAtDOM(containerElement);
								const current = view.state.doc.sliceString(start, start + source.length);
								const result = setAttachmentImagePresentation(current, path, next);
								if (result.changes.length === 0) return;

								view.dispatch({
									changes: result.changes.map((change) => ({
										from: start + change.from,
										to: start + change.to,
										insert: change.insert
									}))
								});
							}
						: undefined,
					onOpenWhiteboard: (path) => {
						containerElement.dispatchEvent(
							new CustomEvent('my-notes:open-whiteboard', { bubbles: true, detail: { path } })
						);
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
