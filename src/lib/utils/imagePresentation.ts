export type ImageAlignment = 'left' | 'center' | 'right';
export type ImageWidthPreset = 'actual' | '10' | '25' | '50' | '100';

export interface ImagePresentation {
	width: ImageWidthPreset;
	align: ImageAlignment;
}

export const DEFAULT_IMAGE_PRESENTATION: ImagePresentation = {
	width: 'actual',
	align: 'left'
};

const WIDTHS = new Set<ImageWidthPreset>(['actual', '10', '25', '50', '100']);
const ALIGNMENTS = new Set<ImageAlignment>(['left', 'center', 'right']);

/** Reads a width token, accepting an optional trailing `%`. */
export function parsePresentationWidth(
	value: string | null | undefined
): ImageWidthPreset | undefined {
	const raw = (value ?? '').trim().replace(/%$/, '');
	return WIDTHS.has(raw as ImageWidthPreset) ? (raw as ImageWidthPreset) : undefined;
}

/** Reads an alignment token, accepting the British `centre` spelling. */
export function parsePresentationAlignment(
	value: string | null | undefined
): ImageAlignment | undefined {
	const raw = (value ?? '').trim().toLowerCase();
	if (raw === 'centre') return 'center';
	return ALIGNMENTS.has(raw as ImageAlignment) ? (raw as ImageAlignment) : undefined;
}

/** Reads the `w` and `a` image presentation query parameters. */
export function parseImagePresentation(source: string): ImagePresentation {
	const query = source.split('#')[0].split('?')[1] ?? '';
	const params = new URLSearchParams(query);

	return {
		width: parsePresentationWidth(params.get('w')) ?? DEFAULT_IMAGE_PRESENTATION.width,
		align: parsePresentationAlignment(params.get('a')) ?? DEFAULT_IMAGE_PRESENTATION.align
	};
}

/** Rewrites only the presentation parameters, preserving other query values and hash. */
export function imageUrlWithPresentation(path: string, presentation: ImagePresentation): string {
	const [withQuery, hash = ''] = path.split('#', 2);
	const [base, query = ''] = withQuery.split('?', 2);
	const params = new URLSearchParams(query);

	if (presentation.width === 'actual') params.delete('w');
	else params.set('w', presentation.width);

	if (presentation.align === 'left') params.delete('a');
	else params.set('a', presentation.align);

	const nextQuery = params.toString();
	return `${base}${nextQuery ? `?${nextQuery}` : ''}${hash ? `#${hash}` : ''}`;
}

/** Adds the width/alignment attributes consumed by the shared image CSS. */
export function applyImagePresentation(
	renderWrapper: HTMLElement,
	presentation: ImagePresentation
): void {
	if (presentation.width === 'actual') {
		renderWrapper.removeAttribute('data-width');
	} else {
		renderWrapper.dataset.width = presentation.width;
	}

	if (presentation.align === 'left') {
		renderWrapper.removeAttribute('data-align');
	} else {
		renderWrapper.dataset.align = presentation.align;
	}
}

/**
 * Applies legacy `<img width height>` attributes. Kept for existing notes and v1
 * imports; the new Markdown presets do not use pixel sizing.
 */
export function applyLegacyImageSize(
	wrapper: HTMLElement,
	image: HTMLImageElement,
	width?: number,
	height?: number
): void {
	const apply = () => applyStoredSize(wrapper, image, width, height);
	apply();
	// Height-only sizing needs the real image ratio, which arrives with the load.
	image.addEventListener('load', apply);
}

function applyStoredSize(
	wrapper: HTMLElement,
	image: HTMLImageElement,
	width?: number,
	height?: number
): void {
	const hasWidth = Number.isFinite(width) && (width ?? 0) > 0;
	const hasHeight = Number.isFinite(height) && (height ?? 0) > 0;
	if (!hasWidth && !hasHeight) return;

	wrapper.style.maxWidth = '100%';

	if (hasWidth && hasHeight) {
		wrapper.style.width = `${width}px`;
		wrapper.style.aspectRatio = `${width} / ${height}`;
		image.style.width = '100%';
		image.style.height = '100%';
		image.style.objectFit = 'fill';
		return;
	}

	if (hasWidth) {
		wrapper.style.width = `${width}px`;
		wrapper.style.aspectRatio = '';
		image.style.width = '100%';
		image.style.height = 'auto';
		image.style.objectFit = '';
		return;
	}

	if (image.naturalWidth > 0 && image.naturalHeight > 0) {
		const derivedWidth = ((height ?? 0) * image.naturalWidth) / image.naturalHeight;
		wrapper.style.width = `${derivedWidth}px`;
		wrapper.style.aspectRatio = `${derivedWidth} / ${height}`;
		image.style.width = '100%';
		image.style.height = '100%';
		image.style.objectFit = 'fill';
		return;
	}

	wrapper.style.width = '';
	wrapper.style.aspectRatio = '';
	image.style.width = 'auto';
	image.style.height = `${height}px`;
	image.style.objectFit = '';
}

interface SizeOption {
	value: ImageWidthPreset;
	label: string;
	title: string;
}

const SIZE_OPTIONS: SizeOption[] = [
	{ value: 'actual', label: '1:1', title: 'Actual size' },
	{ value: '10', label: '10%', title: '10% width' },
	{ value: '25', label: '25%', title: '25% width' },
	{ value: '50', label: '50%', title: '50% width' },
	{ value: '100', label: '100%', title: '100% width' }
];

const ALIGN_OPTIONS: Array<{ value: ImageAlignment; label: string }> = [
	{ value: 'left', label: 'Align image left' },
	{ value: 'center', label: 'Align image centre' },
	{ value: 'right', label: 'Align image right' }
];

export interface PresentationControlLabels {
	group: string;
	size: string;
	alignment: string;
	alignOptions?: Record<ImageAlignment, string>;
}

export interface PresentationControlOptions {
	labels?: PresentationControlLabels;
	/** Writes the presentation attributes onto the render wrapper. */
	apply?: (renderWrapper: HTMLElement, presentation: ImagePresentation) => void;
}

const IMAGE_CONTROL_LABELS: PresentationControlLabels = {
	group: 'Image presentation',
	size: 'Image size',
	alignment: 'Image alignment',
	alignOptions: {
		left: 'Align image left',
		center: 'Align image centre',
		right: 'Align image right'
	}
};

/**
 * One hover pill with preset widths and alignment anchors. Used by the editor
 * only; the read-only render and print show the result without controls.
 */
export function attachPresentationControl(
	controlWrapper: HTMLElement,
	renderWrapper: HTMLElement,
	presentation: ImagePresentation,
	onPresentation: (presentation: ImagePresentation) => void,
	options: PresentationControlOptions = {}
): void {
	const labels = options.labels ?? IMAGE_CONTROL_LABELS;
	const apply = options.apply ?? applyImagePresentation;

	const controls = document.createElement('span');
	controls.className = 'attachment-pill';
	controls.setAttribute('role', 'group');
	controls.setAttribute('aria-label', labels.group);

	const sizeGroup = document.createElement('span');
	sizeGroup.className = 'attachment-pill-group';
	sizeGroup.setAttribute('role', 'group');
	sizeGroup.setAttribute('aria-label', labels.size);

	const alignGroup = document.createElement('span');
	alignGroup.className = 'attachment-pill-group';
	alignGroup.setAttribute('role', 'group');
	alignGroup.setAttribute('aria-label', labels.alignment);

	let current = presentation;

	const setPressed = (button: HTMLButtonElement, pressed: boolean) => {
		button.setAttribute('aria-pressed', String(pressed));
	};

	for (const option of SIZE_OPTIONS) {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'attachment-pill-button size';
		button.textContent = option.label;
		button.title = option.title;
		button.setAttribute('aria-label', option.title);
		setPressed(button, option.value === current.width);
		button.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			if (option.value === current.width) return;

			current = { ...current, width: option.value };
			apply(renderWrapper, current);
			for (const candidate of sizeGroup.querySelectorAll('.attachment-pill-button')) {
				setPressed(candidate as HTMLButtonElement, candidate === button);
			}
			onPresentation(current);
		});
		sizeGroup.append(button);
	}

	const divider = document.createElement('span');
	divider.className = 'attachment-pill-divider';

	for (const option of ALIGN_OPTIONS) {
		const label = labels.alignOptions?.[option.value] ?? option.label;
		const button = document.createElement('button');
		button.type = 'button';
		button.className = `attachment-pill-button align ${option.value}`;
		button.setAttribute('aria-label', label);
		button.title = label;
		setPressed(button, option.value === current.align);
		button.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			if (option.value === current.align) return;

			current = { ...current, align: option.value };
			apply(renderWrapper, current);
			for (const candidate of alignGroup.querySelectorAll('.attachment-pill-button')) {
				setPressed(candidate as HTMLButtonElement, candidate === button);
			}
			onPresentation(current);
		});
		alignGroup.append(button);
	}

	controls.append(sizeGroup, divider, alignGroup);
	controlWrapper.append(controls);
}

export function attachImagePresentationControl(
	imageWrapper: HTMLElement,
	renderWrapper: HTMLElement,
	presentation: ImagePresentation,
	onPresentation: (presentation: ImagePresentation) => void
): void {
	attachPresentationControl(imageWrapper, renderWrapper, presentation, onPresentation);
}
