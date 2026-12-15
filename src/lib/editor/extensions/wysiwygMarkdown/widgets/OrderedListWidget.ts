import { WidgetType } from '@codemirror/view';

/** Shows the derived hierarchical label instead of the raw Markdown number. */
export class OrderedListWidget extends WidgetType {
	constructor(private label: string) {
		super();
	}

	eq(widget: WidgetType): boolean {
		return widget instanceof OrderedListWidget && this.label === widget.label;
	}

	toDOM(): HTMLElement {
		const marker = document.createElement('span');
		marker.className = 'cm-ordered cm-ordered-widget';
		marker.textContent = this.label;
		return marker;
	}
}
