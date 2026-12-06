/**
 * CodeMirror only renders the visible viewport, so printing its DOM drops long-note
 * content. Print views render Markdown separately and wait here for images, Blobs and
 * Mermaid SVGs to finish before opening the print dialog.
 */
export async function waitForPrintableContent(root: HTMLElement, timeout = 5000): Promise<void> {
	const deadline = performance.now() + timeout;

	while (performance.now() < deadline) {
		const previews = [...root.querySelectorAll<HTMLElement>('[data-preview-ready]')];
		const previewsReady = previews.every((preview) => preview.dataset.previewReady === 'true');

		const images = [...root.querySelectorAll<HTMLImageElement>('img')];
		const imagesReady = images.every((image) => {
			if (!image.complete) return false;
			if (!image.dataset.attachmentSrc) return true;
			return image.naturalWidth > 0;
		});

		const diagrams = [...root.querySelectorAll<HTMLElement>('.mermaid-preview')];
		const diagramsReady = diagrams.every((diagram) => Boolean(diagram.querySelector('svg, pre')));

		if (previewsReady && imagesReady && diagramsReady) return;
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
}
