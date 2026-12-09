import { WidgetType, type EditorView } from '@codemirror/view';
import { parseTaskDateToken, taskDateLabel } from '#lib/utils/taskDates';

/**
 * Renders a Due Date or Completed Date token as a muted chip. A click places
 * the caret inside the token so the raw `@due(…)` text returns for editing.
 */
export class TaskDateWidget extends WidgetType {
	constructor(
		private source: string,
		private from: number
	) {
		super();
	}

	eq(widget: WidgetType): boolean {
		return widget instanceof TaskDateWidget && this.source === widget.source;
	}

	toDOM(view: EditorView): HTMLElement {
		const host = document.createElement('span');
		host.className = 'md-task-date';

		const token = parseTaskDateToken(this.source);
		if (!token) {
			host.textContent = this.source;
			return host;
		}

		host.textContent = taskDateLabel(token.kind, token.date);
		host.dataset.taskDate = token.kind;
		host.title = token.date;

		host.addEventListener('click', (event) => {
			event.preventDefault();
			view.dispatch({ selection: { anchor: this.from } });
			view.focus();
		});

		return host;
	}
}
