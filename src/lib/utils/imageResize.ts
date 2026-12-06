export interface ImageSize {
	width: number;
	height: number;
}

type Corner = 'nw' | 'ne' | 'sw' | 'se';

const MIN_WIDTH = 80;
const MIN_HEIGHT = 60;
const MAX_SIZE = 2400;

function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

function applyLiveSize(
	wrapper: HTMLElement,
	image: HTMLImageElement,
	width: number,
	height: number
) {
	wrapper.style.width = `${Math.round(width)}px`;
	wrapper.style.maxWidth = '100%';
	wrapper.style.aspectRatio = `${width} / ${height}`;
	image.style.width = '100%';
	image.style.height = '100%';
	image.style.objectFit = 'fill';
}

/** Applies a persisted width/height to the wrapper without changing the Markdown yet. */
export function applyImageSize(
	wrapper: HTMLElement,
	image: HTMLImageElement,
	width: number,
	height?: number
): void {
	if (!Number.isFinite(width) || width <= 0) return;

	wrapper.style.width = `${width}px`;
	wrapper.style.maxWidth = '100%';
	image.style.width = '100%';

	if (Number.isFinite(height) && (height ?? 0) > 0) {
		wrapper.style.aspectRatio = `${width} / ${height}`;
		image.style.height = '100%';
		image.style.objectFit = 'fill';
	} else {
		image.style.height = 'auto';
	}
}

/** Adds corner handles that resize width and height. Shift keeps the original proportions. */
export function attachImageResizeHandles(
	image: HTMLImageElement,
	wrapper: HTMLElement,
	onCommit: (size: ImageSize) => void
): void {
	const storedWidth = Number(image.getAttribute('width'));
	const storedHeight = Number(image.getAttribute('height'));
	applyImageSize(wrapper, image, storedWidth, storedHeight);

	const corners: Corner[] = ['nw', 'ne', 'sw', 'se'];

	for (const corner of corners) {
		const handle = document.createElement('button');
		handle.type = 'button';
		handle.className = `attachment-resize-handle ${corner}`;
		handle.setAttribute(
			'aria-label',
			`Resize image from ${corner === 'nw' ? 'top left' : corner === 'ne' ? 'top right' : corner === 'sw' ? 'bottom left' : 'bottom right'}`
		);
		handle.title = 'Drag to resize. Hold Shift to keep proportions.';
		handle.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
		});

		let resizing = false;
		let startX = 0;
		let startY = 0;
		let startWidth = 0;
		let startHeight = 0;
		let changed = false;
		const xSign = corner.includes('e') ? 1 : -1;
		const ySign = corner.includes('s') ? 1 : -1;

		handle.addEventListener('pointerdown', (event) => {
			event.preventDefault();
			event.stopPropagation();
			resizing = true;
			changed = false;
			startX = event.clientX;
			startY = event.clientY;

			const rect = image.getBoundingClientRect();
			startWidth = Number(image.getAttribute('width')) || rect.width || image.naturalWidth || 240;
			startHeight =
				Number(image.getAttribute('height')) || rect.height || image.naturalHeight || 160;

			handle.setPointerCapture(event.pointerId);
		});

		handle.addEventListener('pointermove', (event) => {
			if (!resizing) return;
			event.preventDefault();
			event.stopPropagation();

			const dx = event.clientX - startX;
			const dy = event.clientY - startY;
			let width = startWidth + xSign * dx;
			let height = startHeight + ySign * dy;

			if (event.shiftKey) {
				const scaleX = width / startWidth;
				const scaleY = height / startHeight;
				const scale = Math.abs(scaleX - 1) >= Math.abs(scaleY - 1) ? scaleX : scaleY;
				width = startWidth * scale;
				height = startHeight * scale;
			}

			width = clamp(width, MIN_WIDTH, MAX_SIZE);
			height = clamp(height, MIN_HEIGHT, MAX_SIZE);
			changed = true;
			applyLiveSize(wrapper, image, width, height);
		});

		handle.addEventListener('pointerup', (event) => {
			if (!resizing) return;
			resizing = false;
			event.preventDefault();
			event.stopPropagation();
			if (handle.hasPointerCapture(event.pointerId)) {
				handle.releasePointerCapture(event.pointerId);
			}
			if (!changed) return;

			const width = Math.round(image.getBoundingClientRect().width);
			const height = Math.round(image.getBoundingClientRect().height);
			onCommit({ width, height });
		});

		wrapper.appendChild(handle);
	}
}
