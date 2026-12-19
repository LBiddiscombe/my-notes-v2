import { describe, expect, it } from 'vitest';
import { EditorState, EditorSelection } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { activeMermaidBlock, fitExpandedPreview, fitMermaidDiagram } from './mermaidPreview';

function stateAt(doc: string, from: number, to = from): EditorState {
	return EditorState.create({
		doc,
		selection: EditorSelection.single(from, to),
		extensions: [markdown({ base: markdownLanguage })]
	});
}

describe('activeMermaidBlock', () => {
	const doc = [
		'Intro',
		'',
		'```mermaid',
		'graph LR',
		'A --> B',
		'```',
		'',
		'```js',
		'const x = 1;',
		'```',
		'',
		'Outro'
	].join('\n');

	it('finds the mermaid fence containing the caret', () => {
		const caret = doc.indexOf('A --> B');
		const block = activeMermaidBlock(stateAt(doc, caret));

		expect(block).not.toBeNull();
		expect(block?.from).toBe(doc.indexOf('```mermaid'));
		expect(block?.code).toBe('graph LR\nA --> B');
	});

	it('returns null when the caret is outside a mermaid fence', () => {
		expect(activeMermaidBlock(stateAt(doc, 0))).toBeNull();
		expect(activeMermaidBlock(stateAt(doc, doc.indexOf('Outro')))).toBeNull();
		expect(activeMermaidBlock(stateAt(doc, doc.indexOf('const')))).toBeNull();
	});

	it('ignores non-mermaid fences even when they look similar', () => {
		const source = '```mermaidx\ngraph LR\nA --> B\n```';
		const caret = source.indexOf('A --> B');
		expect(activeMermaidBlock(stateAt(source, caret))).toBeNull();
	});

	it('requires the whole selection to be inside the fence', () => {
		const carets = doc.indexOf('A --> B');
		expect(activeMermaidBlock(stateAt(doc, 0, carets + 3))).toBeNull();
		expect(activeMermaidBlock(stateAt(doc, carets, carets + 3))?.code).toBe('graph LR\nA --> B');
	});

	it('tracks the block being edited when there are several', () => {
		const source = [
			'```mermaid',
			'graph LR',
			'A --> B',
			'```',
			'',
			'```mermaid',
			'graph TD',
			'C --> D',
			'```'
		].join('\n');
		const first = activeMermaidBlock(stateAt(source, source.indexOf('A --> B')));
		const second = activeMermaidBlock(stateAt(source, source.indexOf('C --> D')));

		expect(first?.code).toBe('graph LR\nA --> B');
		expect(second?.code).toBe('graph TD\nC --> D');
		expect(first?.key).not.toBe(second?.key);
	});

	it('finds a sized and aligned mermaid fence', () => {
		const source = '```mermaid {w=25 a=right}\ngraph LR\nA --> B\n```';
		const block = activeMermaidBlock(stateAt(source, source.indexOf('A --> B')));

		expect(block).not.toBeNull();
		expect(block?.code).toBe('graph LR\nA --> B');
	});

	it('keeps an empty mermaid block active for its placeholder', () => {
		const source = '```mermaid\n```';
		const block = activeMermaidBlock(stateAt(source, source.indexOf('\n') + 1));
		expect(block?.code).toBe('');
	});
});

describe('fitMermaidDiagram', () => {
	const base = { availableWidth: 300, availableHeight: 300 };

	it('keeps small diagrams at natural size', () => {
		const fit = fitMermaidDiagram({ ...base, naturalWidth: 200, naturalHeight: 100 });
		expect(fit.scale).toBe(1);
		expect(fit.width).toBe(200);
		expect(fit.height).toBe(100);
		expect(fit.scrollsVertically).toBe(false);
	});

	it('shrinks wide diagrams to fit the panel width', () => {
		const fit = fitMermaidDiagram({ ...base, naturalWidth: 600, naturalHeight: 150 });
		expect(fit.scale).toBeCloseTo(0.5);
		expect(fit.width).toBeCloseTo(300);
		expect(fit.height).toBeCloseTo(75);
		expect(fit.scrollsVertically).toBe(false);
	});

	it('fits tall diagrams by height when they stay above the width floor', () => {
		const fit = fitMermaidDiagram({ ...base, naturalWidth: 300, naturalHeight: 600 });
		expect(fit.scale).toBeCloseTo(0.5);
		expect(fit.width).toBeCloseTo(150);
		expect(fit.height).toBeCloseTo(300);
		expect(fit.scrollsVertically).toBe(false);
	});

	it('stops at half the panel width and scrolls vertically for very tall diagrams', () => {
		const fit = fitMermaidDiagram({ ...base, naturalWidth: 300, naturalHeight: 1200 });
		// Height-fit would be 0.25 (75px wide); floor is 0.5 (150px wide).
		expect(fit.scale).toBeCloseTo(0.5);
		expect(fit.width).toBeCloseTo(150);
		expect(fit.height).toBeCloseTo(600);
		expect(fit.scrollsVertically).toBe(true);
	});

	it('does not upscale naturally narrow diagrams', () => {
		const fit = fitMermaidDiagram({ ...base, naturalWidth: 100, naturalHeight: 1000 });
		expect(fit.scale).toBe(1);
		expect(fit.width).toBe(100);
		expect(fit.scrollsVertically).toBe(true);
	});

	it('returns an empty fit for missing dimensions or zero space', () => {
		expect(fitMermaidDiagram({ ...base, naturalWidth: 0, naturalHeight: 100 }).width).toBe(0);
		expect(
			fitMermaidDiagram({ ...base, availableWidth: 0, naturalWidth: 100, naturalHeight: 100 }).width
		).toBe(0);
	});
});

describe('fitExpandedPreview', () => {
	const base = {
		naturalWidth: 1000,
		naturalHeight: 200,
		collapsedPanelWidth: 320,
		collapsedPanelHeight: 80,
		maxPanelWidth: 960,
		maxPanelHeight: 600,
		chromeX: 26,
		chromeY: 26
	};

	it('grows the panel and diagram to fill the allowed width', () => {
		const preview = fitExpandedPreview(base);
		expect(preview.diagramWidth).toBeCloseTo(934);
		expect(preview.diagramHeight).toBeCloseTo(186.8, 1);
		expect(preview.panelWidth).toBeCloseTo(960);
		expect(preview.panelHeight).toBeCloseTo(212.8, 1);
	});

	it('fits very tall diagrams inside the max height instead of forcing natural width', () => {
		const preview = fitExpandedPreview({
			...base,
			naturalWidth: 300,
			naturalHeight: 2400
		});
		expect(preview.diagramHeight).toBeCloseTo(574);
		expect(preview.diagramWidth).toBeCloseTo(71.75, 1);
		expect(preview.panelHeight).toBeCloseTo(600);
		// Panel keeps its resting width and centres the narrow diagram.
		expect(preview.panelWidth).toBeCloseTo(320);
	});

	it('keeps the resting footprint when the natural diagram is tiny', () => {
		const preview = fitExpandedPreview({
			...base,
			naturalWidth: 120,
			naturalHeight: 60
		});
		expect(preview.diagramWidth).toBe(120);
		expect(preview.diagramHeight).toBe(60);
		expect(preview.panelWidth).toBe(320);
		expect(preview.panelHeight).toBe(86);
	});
});
