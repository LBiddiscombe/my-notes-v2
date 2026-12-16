import '@quickdrawjs/core/quickdraw.css';
import { Editor, Store, createQuickdraw, type Snapshot } from '@quickdrawjs/core';
import type {
	MountWhiteboardOptions,
	WhiteboardAdapter,
	WhiteboardEditorHandle,
	WhiteboardTheme
} from './types';

const PROVIDER_ID = 'quickdraw';
const SOURCE_VERSION = 1;

function isSnapshot(value: unknown): value is Snapshot {
	if (!value || typeof value !== 'object') return false;
	const document = (value as { document?: unknown }).document;
	if (!document || typeof document !== 'object') return false;
	const store = (document as { store?: unknown }).store;
	return Boolean(store) && typeof store === 'object' && !Array.isArray(store);
}

async function onWhitePaper(blob: Blob): Promise<Blob> {
	const bitmap = await createImageBitmap(blob);
	try {
		const canvas = document.createElement('canvas');
		canvas.width = bitmap.width;
		canvas.height = bitmap.height;
		const context = canvas.getContext('2d');
		if (!context) throw new Error('Could not prepare the whiteboard preview.');

		context.fillStyle = '#ffffff';
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.drawImage(bitmap, 0, 0);

		return await new Promise<Blob>((resolve, reject) => {
			canvas.toBlob((result) => {
				if (result) resolve(result);
				else reject(new Error('Could not prepare the whiteboard preview.'));
			}, 'image/png');
		});
	} finally {
		bitmap.close();
	}
}

export const quickdrawAdapter: WhiteboardAdapter = {
	id: PROVIDER_ID,
	version: SOURCE_VERSION,

	mount(options: MountWhiteboardOptions): Promise<WhiteboardEditorHandle> {
		if (options.source !== null && !isSnapshot(options.source)) {
			throw new Error('This Whiteboard Source is not a valid Quickdraw document.');
		}

		const instance = createQuickdraw({
			container: options.container,
			theme: options.theme,
			grid: 'lines'
		});
		const { editor } = instance;

		if (options.source) editor.store.loadSnapshot(options.source, 'remote');
		editor.fitContent();

		const unsubscribe = editor.store.listen((_diff, source) => {
			if (source === 'user') options.onChange();
		});

		return Promise.resolve({
			provider: PROVIDER_ID,
			version: SOURCE_VERSION,
			getSource: () => editor.store.getSnapshot(),
			hasContent: () => editor.store.shapes().length > 0,
			async exportPreview(): Promise<Blob | null> {
				const container = document.createElement('div');
				container.style.cssText =
					'position:fixed;left:-10000px;top:0;width:320px;height:240px;pointer-events:none;';
				document.body.appendChild(container);

				const store = new Store();
				store.loadSnapshot(editor.store.getSnapshot(), 'remote');
				const exportEditor = new Editor({
					container,
					store,
					theme: 'light',
					grid: 'none'
				});

				try {
					const transparent = await exportEditor.exportImage({
						background: false,
						scale: 2,
						margin: 48
					});
					if (!transparent) return null;
					return await onWhitePaper(transparent);
				} finally {
					exportEditor.destroy();
					container.remove();
				}
			},
			setTheme(theme: WhiteboardTheme) {
				editor.setTheme(theme);
			},
			destroy() {
				unsubscribe();
				instance.destroy();
			}
		});
	}
};
