import { describe, expect, it } from 'vitest';
import {
	DEFAULT_IMAGE_PRESENTATION,
	imageUrlWithPresentation,
	parseImagePresentation
} from './imagePresentation';

describe('parseImagePresentation', () => {
	it('defaults to actual size, left aligned', () => {
		expect(parseImagePresentation('attachments/id/pic.png')).toEqual(DEFAULT_IMAGE_PRESENTATION);
	});

	it('reads width and alignment from the query', () => {
		expect(parseImagePresentation('attachments/id/pic.png?w=50&a=center')).toEqual({
			width: '50',
			align: 'center'
		});
	});

	it('accepts percentages, centre and unknown values safely', () => {
		expect(parseImagePresentation('attachments/id/pic.png?w=25%25&a=centre')).toEqual({
			width: '25',
			align: 'center'
		});
		expect(parseImagePresentation('attachments/id/pic.png?w=75&a=middle')).toEqual({
			width: 'actual',
			align: 'left'
		});
	});
});

describe('imageUrlWithPresentation', () => {
	it('writes and removes only the presentation parameters', () => {
		expect(
			imageUrlWithPresentation('attachments/id/pic.png?x=1#frag', {
				width: '50',
				align: 'right'
			})
		).toBe('attachments/id/pic.png?x=1&w=50&a=right#frag');

		expect(
			imageUrlWithPresentation('attachments/id/pic.png?x=1&w=50&a=right#frag', {
				width: 'actual',
				align: 'left'
			})
		).toBe('attachments/id/pic.png?x=1#frag');
	});
});
