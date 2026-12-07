import { EditorView, WidgetType } from '@codemirror/view';
import { readNote, toggleTask } from '#lib/noteSyntax';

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
			const doc = view.state.doc.toString();
			const line = view.state.doc.lineAt(this.from).number - 1;
			const task = readNote(doc).tasks.find((candidate) => candidate.line === line);
			if (!task) return;

			const result = toggleTask(doc, task.index);
			if (result.changes.length === 0) return;

			view.dispatch({ changes: result.changes });
		};

		return containerElement;
	}
}
