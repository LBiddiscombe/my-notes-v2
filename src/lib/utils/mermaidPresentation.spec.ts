import { describe, expect, it } from 'vitest';
import {
	DEFAULT_MERMAID_PRESENTATION,
	isMermaidInfo,
	mermaidInfoWithPresentation,
	parseMermaidInfo
} from './mermaidPresentation';

describe('parseMermaidInfo', () => {
	it('defaults to actual size and centred alignment', () => {
		expect(parseMermaidInfo('mermaid')?.presentation).toEqual(DEFAULT_MERMAID_PRESENTATION);
		expect(parseMermaidInfo('mermaid {}')?.presentation).toEqual(DEFAULT_MERMAID_PRESENTATION);
	});

	it('reads width and alignment attributes', () => {
		expect(parseMermaidInfo('mermaid {w=25 a=right}')?.presentation).toEqual({
			width: '25',
			align: 'right'
		});
	});

	it('accepts percentages, centre and unknown values safely', () => {
		expect(parseMermaidInfo('mermaid {w=50% a=centre}')?.presentation).toEqual({
			width: '50',
			align: 'center'
		});
		expect(parseMermaidInfo('mermaid {w=75 a=middle}')?.presentation).toEqual({
			width: 'actual',
			align: 'center'
		});
	});

	it('only treats mermaid and mermaid {...} as mermaid fences', () => {
		expect(isMermaidInfo('mermaid')).toBe(true);
		expect(isMermaidInfo('mermaid {a=left}')).toBe(true);
		expect(isMermaidInfo('mermaidx')).toBe(false);
		expect(isMermaidInfo('mermaid {a=left} extra')).toBe(false);
		expect(isMermaidInfo('js {a=left}')).toBe(false);
		expect(isMermaidInfo('')).toBe(false);
	});
});

describe('mermaidInfoWithPresentation', () => {
	it('writes and removes only the presentation attributes', () => {
		expect(mermaidInfoWithPresentation('mermaid', { width: '25', align: 'right' })).toBe(
			'mermaid {w=25 a=right}'
		);
		expect(
			mermaidInfoWithPresentation('mermaid {w=25 a=right}', {
				width: 'actual',
				align: 'center'
			})
		).toBe('mermaid');
		expect(
			mermaidInfoWithPresentation('mermaid {w=25 a=right}', {
				width: 'actual',
				align: 'left'
			})
		).toBe('mermaid {a=left}');
	});

	it('preserves unknown attribute tokens', () => {
		expect(
			mermaidInfoWithPresentation('mermaid {x=1 w=50 a=right}', {
				width: '10',
				align: 'right'
			})
		).toBe('mermaid {x=1 w=10 a=right}');
		expect(
			mermaidInfoWithPresentation('mermaid {x=1}', {
				width: 'actual',
				align: 'center'
			})
		).toBe('mermaid {x=1}');
	});

	it('leaves non-mermaid info strings untouched', () => {
		expect(mermaidInfoWithPresentation('mermaidx', { width: '25', align: 'right' })).toBe(
			'mermaidx'
		);
	});
});
