import { EditorView, WidgetType } from '@codemirror/view';
import { todayISO } from '#lib/utils/date';

const COMPLETED_RE = /\s*@completed\(\d{4}-\d{2}-\d{2}\)/g;

export class TaskMarkerWidget extends WidgetType {
	constructor(
		private source: string,
		private from: number
	) {
		super();
	}

	eq(widget: WidgetType): boolean {
		if (widget instanceof TaskMarkerWidget) {
			return this.source === widget.source;
		}
		return false;
	}

	toDOM(view: EditorView): HTMLElement {
		const containerElement = document.createElement('span');
		const checked = this.source.charAt(1).toLowerCase() === 'x';

		containerElement.innerHTML = `<input type='checkbox' class='mr-1 ml-2 h-4 w-4 cursor-pointer rounded align-baseline' ${checked ? 'checked' : ''}>`;

		containerElement.onclick = () => {
			const line = view.state.doc.lineAt(this.from);
			const match = line.text.match(/^(\s*[-*] )\[[ xX]\](.*)$/);
			if (!match) return;

			const [, prefix, rest] = match;
			const nextChecked = !checked;
			let content = rest.replace(COMPLETED_RE, '');
			if (nextChecked) content = `${content.trimEnd()} @completed(${todayISO()})`;

			const insert = `${prefix}[${nextChecked ? 'x' : ' '}]${content}`;
			view.dispatch({ changes: { from: line.from, to: line.to, insert } });
		};

		return containerElement;
	}
}
