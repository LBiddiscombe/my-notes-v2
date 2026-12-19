import { EXPORT_PADDING, MAX_EXPORT_SIDE } from '../engine/constants';
import { contentBounds } from '../engine/geometry';
import { drawWhiteboard, paletteFor } from '../engine/render';
import type { WhiteboardSource } from '../engine/types';

/** Renders the whole board to a light-theme PNG preview on an offscreen canvas. */
export async function exportWhiteboardPng(
	source: WhiteboardSource,
	fontFamily: string
): Promise<Blob | null> {
	const bounds = contentBounds(source.elements, EXPORT_PADDING);
	if (!bounds) return null;

	const width = bounds.width;
	const height = bounds.height;
	const maxArea = MAX_EXPORT_SIDE * MAX_EXPORT_SIDE;
	let scale = 1;
	while (
		scale > 0.25 &&
		(width * scale > MAX_EXPORT_SIDE ||
			height * scale > MAX_EXPORT_SIDE ||
			width * scale * (height * scale) > maxArea)
	) {
		scale -= 0.25;
	}
	if (width * scale > MAX_EXPORT_SIDE || height * scale > MAX_EXPORT_SIDE) {
		throw new Error('The board is too large to export as a preview. Move items closer together.');
	}

	const offscreen = document.createElement('canvas');
	offscreen.width = Math.max(1, Math.ceil(width * scale));
	offscreen.height = Math.max(1, Math.ceil(height * scale));
	const context = offscreen.getContext('2d');
	if (!context) throw new Error('Could not render the whiteboard preview.');

	const palette = paletteFor('light');
	context.fillStyle = '#FFFFFF';
	context.fillRect(0, 0, offscreen.width, offscreen.height);
	context.setTransform(scale, 0, 0, scale, -bounds.minX * scale, -bounds.minY * scale);
	drawWhiteboard(context, source.elements, source.connections, null, palette, fontFamily);

	return await new Promise<Blob | null>((resolve) => {
		offscreen.toBlob((blob) => resolve(blob ?? null), 'image/png');
	});
}
