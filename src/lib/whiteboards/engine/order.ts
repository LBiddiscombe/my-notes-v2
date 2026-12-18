import type { WhiteboardElement, WhiteboardLayerCommand } from './types';

export interface LayerMoveResult {
	elements: WhiteboardElement[];
	changed: boolean;
}

/**
 * Reorders elements while preserving the selection's internal order. Elements
 * are stored back-to-front, matching hit-testing and render order.
 */
export function moveElementsLayer(
	elements: readonly WhiteboardElement[],
	selection: ReadonlySet<string>,
	command: WhiteboardLayerCommand
): LayerMoveResult {
	const next = [...elements];
	if (selection.size === 0) return { elements: next, changed: false };

	const selected = (element: WhiteboardElement) => selection.has(element.id);

	if (command === 'toFront') {
		next.splice(0, next.length, ...next.filter((el) => !selected(el)), ...next.filter(selected));
	} else if (command === 'toBack') {
		next.splice(0, next.length, ...next.filter(selected), ...next.filter((el) => !selected(el)));
	} else if (command === 'forward') {
		for (let index = next.length - 2; index >= 0; index -= 1) {
			if (selected(next[index]) && !selected(next[index + 1])) {
				[next[index], next[index + 1]] = [next[index + 1], next[index]];
			}
		}
	} else {
		for (let index = 1; index < next.length; index += 1) {
			if (selected(next[index]) && !selected(next[index - 1])) {
				[next[index - 1], next[index]] = [next[index], next[index - 1]];
			}
		}
	}

	const changed = next.some((element, index) => element !== elements[index]);
	return { elements: next, changed };
}

export function canMoveElementsLayer(
	elements: readonly WhiteboardElement[],
	selection: ReadonlySet<string>,
	command: WhiteboardLayerCommand
): boolean {
	return moveElementsLayer(elements, selection, command).changed;
}
