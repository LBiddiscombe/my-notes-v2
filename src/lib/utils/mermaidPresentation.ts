import type { ImagePresentation } from './imagePresentation';
import {
	parsePresentationAlignment,
	parsePresentationWidth,
	type PresentationControlLabels
} from './imagePresentation';

export type MermaidPresentation = ImagePresentation;

export const DEFAULT_MERMAID_PRESENTATION: MermaidPresentation = {
	width: 'actual',
	align: 'center'
};

export const MERMAID_CONTROL_LABELS: PresentationControlLabels = {
	group: 'Diagram presentation',
	size: 'Diagram size',
	alignment: 'Diagram alignment',
	alignOptions: {
		left: 'Align diagram left',
		center: 'Align diagram centre',
		right: 'Align diagram right'
	}
};

const MERMAID_INFO_RE = /^mermaid(?:\s+\{([^}]*)\})?$/;
const ATTRIBUTE_RE = /^([^=\s]+)=(.*)$/;

export interface ParsedMermaidInfo {
	presentation: MermaidPresentation;
}

function parseAttributes(attributes: string): MermaidPresentation {
	let width = DEFAULT_MERMAID_PRESENTATION.width;
	let align = DEFAULT_MERMAID_PRESENTATION.align;

	for (const match of attributes.matchAll(/\S+/g)) {
		const pair = ATTRIBUTE_RE.exec(match[0]);
		if (!pair) continue;

		const key = pair[1].toLowerCase();
		const value = pair[2].replace(/^["']|["']$/g, '');
		if (key === 'w') width = parsePresentationWidth(value) ?? DEFAULT_MERMAID_PRESENTATION.width;
		if (key === 'a')
			align = parsePresentationAlignment(value) ?? DEFAULT_MERMAID_PRESENTATION.align;
	}

	return { width, align };
}

/**
 * Reads a Mermaid fence info string. Only `mermaid` and `mermaid {...}` are
 * Mermaid blocks; anything else is left for the ordinary code highlighter.
 */
export function parseMermaidInfo(info: string): ParsedMermaidInfo | null {
	const match = MERMAID_INFO_RE.exec(info.trim());
	if (!match) return null;

	return { presentation: parseAttributes(match[1] ?? '') };
}

export function isMermaidInfo(info: string): boolean {
	return parseMermaidInfo(info) !== null;
}

/**
 * Rewrites only the `w` and `a` attributes, preserving unknown tokens in the
 * attribute block. Defaults are omitted to keep notes terse.
 */
export function mermaidInfoWithPresentation(
	info: string,
	presentation: MermaidPresentation
): string {
	const match = MERMAID_INFO_RE.exec(info.trim());
	if (!match) return info;

	const tokens = (match[1] ?? '').match(/\S+/g) ?? [];
	const preserved = tokens.filter((token) => {
		const pair = ATTRIBUTE_RE.exec(token);
		const key = pair?.[1].toLowerCase();
		return key !== 'w' && key !== 'a';
	});

	if (presentation.width !== DEFAULT_MERMAID_PRESENTATION.width) {
		preserved.push(`w=${presentation.width}`);
	}
	if (presentation.align !== DEFAULT_MERMAID_PRESENTATION.align) {
		preserved.push(`a=${presentation.align}`);
	}

	return preserved.length > 0 ? `mermaid {${preserved.join(' ')}}` : 'mermaid';
}

/** Adds the width/alignment attributes consumed by the shared diagram CSS. */
export function applyMermaidPresentation(
	renderWrapper: HTMLElement,
	presentation: MermaidPresentation
): void {
	if (presentation.width === DEFAULT_MERMAID_PRESENTATION.width) {
		renderWrapper.removeAttribute('data-width');
	} else {
		renderWrapper.dataset.width = presentation.width;
	}

	if (presentation.align === DEFAULT_MERMAID_PRESENTATION.align) {
		renderWrapper.removeAttribute('data-align');
	} else {
		renderWrapper.dataset.align = presentation.align;
	}
}
