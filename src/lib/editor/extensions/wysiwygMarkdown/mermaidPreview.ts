import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import { isMermaidInfo } from '#lib/utils/mermaidPresentation';

export interface ActiveMermaidBlock {
	/** Stable while the caret stays in the same fenced block. */
	key: string;
	from: number;
	to: number;
	code: string;
}

/**
 * Returns the Mermaid fenced block whose raw source is being edited. Mirrors
 * the `FencedCode` + exact `mermaid` info rule used by `decorations.ts`, but
 * keeps an empty block so the preview can show its invalid placeholder.
 */
export function activeMermaidBlock(state: EditorState): ActiveMermaidBlock | null {
	const selection = state.selection.main;
	let active: ActiveMermaidBlock | null = null;

	syntaxTree(state).iterate({
		enter(node) {
			if (node.name !== 'FencedCode') return;

			if (selection.from < node.from || selection.to > node.to) return false;

			const info = node.node.getChild('CodeInfo');
			if (!info || !isMermaidInfo(state.doc.sliceString(info.from, info.to))) return false;

			const codeNode = node.node.getChild('CodeText');
			const code = codeNode ? state.doc.sliceString(codeNode.from, codeNode.to) : '';
			active = { key: String(node.from), from: node.from, to: node.to, code };
			return false;
		}
	});

	return active;
}

export interface ExpandedPreviewInput {
	naturalWidth: number;
	naturalHeight: number;
	collapsedPanelWidth: number;
	collapsedPanelHeight: number;
	maxPanelWidth: number;
	maxPanelHeight: number;
	chromeX: number;
	chromeY: number;
}

export interface ExpandedPreview {
	panelWidth: number;
	panelHeight: number;
	diagramWidth: number;
	diagramHeight: number;
}

/**
 * Fits the diagram into the largest panel allowed by the available screen
 * region, growing the panel with it but never shrinking it below its resting
 * footprint.
 */
export function fitExpandedPreview({
	naturalWidth,
	naturalHeight,
	collapsedPanelWidth,
	collapsedPanelHeight,
	maxPanelWidth,
	maxPanelHeight,
	chromeX,
	chromeY
}: ExpandedPreviewInput): ExpandedPreview {
	const availableWidth = Math.max(0, maxPanelWidth - chromeX);
	const availableHeight = Math.max(0, maxPanelHeight - chromeY);
	const fit = fitMermaidDiagram({
		naturalWidth,
		naturalHeight,
		availableWidth,
		availableHeight,
		minimumWidthFraction: 0
	});

	const panelWidth = Math.max(
		Math.min(collapsedPanelWidth, maxPanelWidth),
		Math.min(maxPanelWidth, fit.width + chromeX)
	);
	const panelHeight = Math.max(
		Math.min(collapsedPanelHeight, maxPanelHeight),
		Math.min(maxPanelHeight, fit.height + chromeY)
	);

	return {
		panelWidth,
		panelHeight,
		diagramWidth: Math.max(0, Math.min(fit.width, panelWidth - chromeX)),
		diagramHeight: Math.max(0, Math.min(fit.height, panelHeight - chromeY))
	};
}

export interface DiagramFitInput {
	naturalWidth: number;
	naturalHeight: number;
	availableWidth: number;
	availableHeight: number;
	/** Width floor as a fraction of the available width before scrolling instead. */
	minimumWidthFraction?: number;
}

export interface DiagramFit {
	width: number;
	height: number;
	scale: number;
	scrollsVertically: boolean;
}

/**
 * Scales a diagram down to fit the panel, but stops at the width floor so a
 * very tall diagram scrolls vertically rather than becoming unreadably small.
 */
export function fitMermaidDiagram({
	naturalWidth,
	naturalHeight,
	availableWidth,
	availableHeight,
	minimumWidthFraction = 0.5
}: DiagramFitInput): DiagramFit {
	const dimensionsValid =
		Number.isFinite(naturalWidth) &&
		naturalWidth > 0 &&
		Number.isFinite(naturalHeight) &&
		naturalHeight > 0;
	const spaceValid =
		Number.isFinite(availableWidth) &&
		availableWidth > 0 &&
		Number.isFinite(availableHeight) &&
		availableHeight > 0;

	if (!dimensionsValid || !spaceValid) {
		return { width: 0, height: 0, scale: 0, scrollsVertically: false };
	}

	const fraction = Math.min(1, Math.max(0, minimumWidthFraction));
	const fitScale = Math.min(1, availableWidth / naturalWidth, availableHeight / naturalHeight);
	const floorScale = Math.min(1, (availableWidth * fraction) / naturalWidth);
	const scale = Math.max(fitScale, floorScale);
	const width = naturalWidth * scale;
	const height = naturalHeight * scale;

	return {
		width,
		height,
		scale,
		scrollsVertically: height > availableHeight + 0.5
	};
}
