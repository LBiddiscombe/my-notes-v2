import { EditorView, WidgetType } from '@codemirror/view';
import { setMermaidPresentation } from '#lib/noteSyntax';
import { attachPresentationControl } from '#lib/utils/imagePresentation';
import {
	applyMermaidPresentation,
	DEFAULT_MERMAID_PRESENTATION,
	MERMAID_CONTROL_LABELS,
	parseMermaidInfo
} from '#lib/utils/mermaidPresentation';
import { mermaidHelper } from './mermaidHelper';

export class MermaidWidget extends WidgetType {
	constructor(
		private source: string,
		private info = 'mermaid'
	) {
		super();
	}

	eq(widget: WidgetType): boolean {
		if (widget instanceof MermaidWidget) {
			return this.source === widget.source && this.info === widget.info;
		}
		return false;
	}

	toDOM(view: EditorView): HTMLElement {
		const parsed = parseMermaidInfo(this.info);
		const presentation = parsed?.presentation ?? DEFAULT_MERMAID_PRESENTATION;
		const containerElement = mermaidHelper.text2SVG(this.source, presentation);

		containerElement.classList.add('cm-mermaid');

		const box = containerElement.querySelector<HTMLElement>('.mermaid-diagram');
		if (box) {
			attachPresentationControl(
				box,
				containerElement,
				presentation,
				(next) => {
					const position = view.posAtDOM(containerElement);
					const result = setMermaidPresentation(view.state.doc.toString(), position, next);
					if (result.changes.length === 0) return;

					view.dispatch({ changes: result.changes });
				},
				{ labels: MERMAID_CONTROL_LABELS, apply: applyMermaidPresentation }
			);
		}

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
