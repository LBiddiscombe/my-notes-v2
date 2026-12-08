import { WidgetType } from '@codemirror/view';

export class CopyCodeWidget extends WidgetType {
	constructor(private code: string) {
		super();
	}

	eq(widget: WidgetType): boolean {
		if (widget instanceof CopyCodeWidget) {
			return this.code === widget.code;
		}
		return false;
	}

	toDOM(): HTMLElement {
		const copyBtn = document.createElement('button');
		copyBtn.textContent = 'Copy';
		copyBtn.className =
			'absolute right-3 rounded-md border border-stone-300 bg-white/90 px-2 py-1 text-xs font-medium text-stone-600 shadow-sm backdrop-blur transition hover:bg-white dark:border-stone-700 dark:bg-stone-800/90 dark:text-stone-300 dark:hover:bg-stone-800';
		copyBtn.onclick = () => {
			navigator.clipboard.writeText(this.code).then(
				() => {
					copyBtn.textContent = 'Copied!';
					setTimeout(() => {
						copyBtn.textContent = 'Copy';
					}, 1000);
				},
				() => {
					copyBtn.textContent = 'Copy failed';
					setTimeout(() => {
						copyBtn.textContent = 'Copy';
					}, 1000);
				}
			);
		};

		return copyBtn;
	}
}
