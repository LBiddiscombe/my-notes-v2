import type { WhiteboardElement } from './types';

export type MeasureText = (text: string, font: string) => number;

export function fontFor(element: WhiteboardElement, fontFamily: string): string {
	const size = element.fontSize || (element.type === 'text' ? 24 : 16);
	const weight = element.type === 'note' ? 500 : 400;
	return `${weight} ${size}px ${fontFamily}`;
}

export function lineHeightFor(element: WhiteboardElement): number {
	const size = element.fontSize || (element.type === 'text' ? 24 : 16);
	return Math.round(size * 1.3);
}

export function wrapTextLines(
	measureText: MeasureText,
	text: string,
	font: string,
	maxWidth: number
): string[] {
	const lines: string[] = [];
	for (const paragraph of String(text || '').split('\n')) {
		if (paragraph === '') {
			lines.push('');
			continue;
		}
		if (maxWidth === Infinity) {
			lines.push(paragraph);
			continue;
		}
		const words = paragraph.split(' ');
		let line = '';
		for (const word of words) {
			const candidate = line ? `${line} ${word}` : word;
			if (measureText(candidate, font) > maxWidth && line) {
				lines.push(line);
				line = word;
			} else {
				line = candidate;
			}
		}
		lines.push(line);
	}
	return lines;
}

export function measureElementText(
	measureText: MeasureText,
	element: WhiteboardElement,
	fontFamily: string
): void {
	const font = fontFor(element, fontFamily);
	const lines = String(element.text || ' ').split('\n');
	let widest = 0;
	for (const line of lines) {
		widest = Math.max(widest, measureText(line || ' ', font));
	}
	element.w = Math.max(20, Math.ceil(widest) + 4);
	element.h = Math.max(lineHeightFor(element), lines.length * lineHeightFor(element));
}
