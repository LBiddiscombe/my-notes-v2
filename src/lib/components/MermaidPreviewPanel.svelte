<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import {
		fitExpandedPreview,
		fitMermaidDiagram,
		type ActiveMermaidBlock
	} from '#lib/editor/extensions/wysiwygMarkdown/mermaidPreview';
	import {
		mermaidHelper,
		themeAppearance,
		type MermaidAppearance
	} from '#lib/editor/extensions/wysiwygMarkdown/widgets/mermaidHelper';

	interface Props {
		block: ActiveMermaidBlock;
	}

	const IDLE_DELAY = 500;
	const MINIMUM_WIDTH_FRACTION = 0.5;

	let { block }: Props = $props();

	let panelEl: HTMLDivElement | undefined;
	let viewportEl: HTMLDivElement | undefined;
	let diagramHost: HTMLDivElement | undefined;

	let displayedSvg = $state('');
	let invalid = $state(false);
	let error = $state('');
	let statusText = $state('');
	let zoomed = $state(false);

	let requestGeneration = 0;
	let firstRender = true;
	let displayedCode: string | null = null;
	let displayedAppearance: MermaidAppearance | null = null;
	let currentSvg: SVGSVGElement | null = null;
	let naturalWidth = 0;
	let naturalHeight = 0;
	let hasSvg = false;
	let compactBounds = { left: 0, top: 0, right: 0, bottom: 0 };
	let themeRequest = 0;

	function panelInteractions(node: HTMLElement) {
		const preventFocusLoss = (event: MouseEvent) => event.preventDefault();
		const zoomIn = () => {
			zoomed = true;
		};
		const zoomOut = () => {
			zoomed = false;
		};

		node.addEventListener('mousedown', preventFocusLoss);
		node.addEventListener('pointerenter', zoomIn);
		node.addEventListener('pointerleave', zoomOut);

		return {
			destroy: () => {
				node.removeEventListener('mousedown', preventFocusLoss);
				node.removeEventListener('pointerenter', zoomIn);
				node.removeEventListener('pointerleave', zoomOut);
			}
		};
	}

	async function renderSource(code: string, generation: number) {
		const result = await mermaidHelper.renderPreview(code);
		if (generation !== requestGeneration) return;

		if (result.ok) {
			const wasInvalid = invalid;
			displayedCode = code;
			displayedAppearance = result.appearance;
			displayedSvg = result.svg;
			invalid = false;
			error = '';
			if (wasInvalid) statusText = 'Mermaid syntax valid';

			if (result.appearance !== themeAppearance()) {
				void refreshTheme();
			}
			return;
		}

		const firstInvalid = !invalid;
		invalid = true;
		error = result.error;
		if (firstInvalid) statusText = `Invalid Mermaid syntax: ${result.error}`;
	}

	async function refreshTheme() {
		const id = ++themeRequest;

		while (id === themeRequest) {
			const code = displayedCode;
			if (code === null) return;
			if (displayedAppearance === themeAppearance()) return;

			const result = await mermaidHelper.renderPreview(code);
			if (id !== themeRequest) return;
			if (!result.ok) return;

			if (displayedCode === code) {
				displayedAppearance = result.appearance;
				displayedSvg = result.svg;
				if (result.appearance === themeAppearance()) return;
			}
		}
	}

	$effect(() => {
		const code = block.code;
		const generation = ++requestGeneration;
		let timer: ReturnType<typeof setTimeout> | undefined;

		if (firstRender) {
			firstRender = false;
			void renderSource(code, generation);
		} else {
			timer = setTimeout(() => {
				timer = undefined;
				void renderSource(code, generation);
			}, IDLE_DELAY);
		}

		return () => {
			if (timer) clearTimeout(timer);
			if (requestGeneration === generation) requestGeneration += 1;
		};
	});

	$effect(() => {
		const svgMarkup = displayedSvg;
		if (!diagramHost) return;

		if (!svgMarkup) {
			currentSvg = null;
			naturalWidth = 0;
			naturalHeight = 0;
			hasSvg = false;
			return;
		}

		const svgElement = diagramHost.querySelector<SVGSVGElement>('svg');
		if (!svgElement) return;
		const replacing = hasSvg;
		hasSvg = true;

		const viewBox = svgElement
			.getAttribute('viewBox')
			?.trim()
			.split(/[\s,]+/)
			.map(Number);
		if (viewBox && viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0) {
			naturalWidth = viewBox[2];
			naturalHeight = viewBox[3];
		} else {
			naturalWidth = Number.parseFloat(svgElement.getAttribute('width') ?? '') || 0;
			naturalHeight = Number.parseFloat(svgElement.getAttribute('height') ?? '') || 0;
		}

		svgElement.style.display = 'block';
		svgElement.style.maxWidth = 'none';
		svgElement.classList.add(
			'shrink-0',
			'transition-[width,height]',
			'duration-200',
			'ease-out',
			'motion-reduce:transition-none'
		);
		currentSvg = svgElement;
		untrack(() => applyFit(zoomed));

		if (replacing && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			svgElement.style.opacity = '0';
			const animation = svgElement.animate([{ opacity: 0 }, { opacity: 1 }], {
				duration: 140,
				easing: 'ease-out'
			});
			void animation.finished.then(
				() => {
					svgElement.style.opacity = '';
				},
				() => {}
			);
		}
	});

	$effect(() => {
		const active = zoomed;
		applyFit(active);
	});

	function panelChrome() {
		if (!panelEl || !viewportEl) return { chromeX: 0, chromeY: 0, paddingY: 0 };
		const panelStyle = getComputedStyle(panelEl);
		const viewportStyle = getComputedStyle(viewportEl);
		const borderX =
			(Number.parseFloat(panelStyle.borderLeftWidth) || 0) +
			(Number.parseFloat(panelStyle.borderRightWidth) || 0);
		const borderY =
			(Number.parseFloat(panelStyle.borderTopWidth) || 0) +
			(Number.parseFloat(panelStyle.borderBottomWidth) || 0);
		const paddingX =
			(Number.parseFloat(viewportStyle.paddingLeft) || 0) +
			(Number.parseFloat(viewportStyle.paddingRight) || 0);
		const paddingY =
			(Number.parseFloat(viewportStyle.paddingTop) || 0) +
			(Number.parseFloat(viewportStyle.paddingBottom) || 0);
		return { chromeX: borderX + paddingX, chromeY: borderY + paddingY, paddingY };
	}

	/** Bottom of the visible app bar / note heading area we must not cover. */
	function topBound(): number {
		let top = 0;
		const content = panelEl?.closest<HTMLElement>('.app-content');
		const mobileHeader = content?.querySelector<HTMLElement>(':scope > header');
		if (mobileHeader) {
			const rect = mobileHeader.getBoundingClientRect();
			if (rect.height > 0) top = Math.max(top, rect.bottom);
		}

		const main = panelEl?.closest<HTMLElement>('.app-main');
		if (!main) return Math.min(top, window.innerHeight);

		const mainTop = main.getBoundingClientRect().top;
		for (const bar of main.querySelectorAll<HTMLElement>('.sticky.top-0')) {
			const rect = bar.getBoundingClientRect();
			if (rect.height > 0 && rect.bottom > 0 && rect.top <= mainTop + 4) {
				top = Math.max(top, rect.bottom);
			}
		}

		for (const header of main.querySelectorAll<HTMLElement>('header')) {
			const rect = header.getBoundingClientRect();
			if (rect.height <= 0 || rect.bottom <= top || rect.top >= window.innerHeight) continue;
			const day = header.closest<HTMLElement>('.journal-day');
			if (day) {
				if (!day.classList.contains('journal-day-active')) continue;
				if (rect.top < window.innerHeight * 0.5) top = Math.max(top, rect.bottom);
				continue;
			}
			if (rect.top <= mainTop + 4) top = Math.max(top, rect.bottom);
		}

		return Math.min(top, window.innerHeight);
	}

	function availableBounds() {
		const gap = 16;
		let left = gap;
		const sidebar = document.querySelector<HTMLElement>('.app-sidebar');
		if (sidebar) {
			const rect = sidebar.getBoundingClientRect();
			if (rect.width > 0 && rect.right > 0) left = Math.max(left, rect.right + gap);
		}

		return {
			left,
			top: topBound() + gap,
			right: window.innerWidth - gap,
			bottom: window.innerHeight - gap
		};
	}

	function applyFit(active: boolean) {
		if (!currentSvg || !panelEl || !viewportEl) return;
		if (naturalWidth <= 0 || naturalHeight <= 0) return;

		const { chromeX, chromeY, paddingY } = panelChrome();
		const collapsedWidth = Math.min(400, Math.max(240, window.innerWidth * 0.25));
		const collapsedAvailableWidth = Math.max(0, collapsedWidth - chromeX);
		const collapsedAvailableHeight = Math.max(0, window.innerHeight * 0.6 - 2 - paddingY);
		if (collapsedAvailableWidth <= 0 || collapsedAvailableHeight <= 0) return;

		const collapsedFit = fitMermaidDiagram({
			naturalWidth,
			naturalHeight,
			availableWidth: collapsedAvailableWidth,
			availableHeight: collapsedAvailableHeight,
			minimumWidthFraction: MINIMUM_WIDTH_FRACTION
		});

		const collapsedHeight = Math.min(collapsedFit.height, collapsedAvailableHeight) + chromeY;
		const compactRight = window.innerWidth - 16;
		const compactBottom = window.innerHeight - 16;
		compactBounds = {
			left: compactRight - collapsedWidth,
			top: compactBottom - collapsedHeight,
			right: compactRight,
			bottom: compactBottom
		};

		let diagramWidth = collapsedFit.width;
		let diagramHeight = collapsedFit.height;
		let panelWidth = `${collapsedWidth}px`;
		let panelHeight = `${collapsedHeight}px`;

		if (active) {
			const bounds = availableBounds();
			const maxPanelWidth = Math.max(0, bounds.right - bounds.left);
			const maxPanelHeight = Math.max(0, bounds.bottom - bounds.top);
			if (maxPanelWidth > 0 && maxPanelHeight > 0) {
				const expanded = fitExpandedPreview({
					naturalWidth,
					naturalHeight,
					collapsedPanelWidth: collapsedWidth,
					collapsedPanelHeight: collapsedHeight,
					maxPanelWidth,
					maxPanelHeight,
					chromeX,
					chromeY
				});
				if (expanded.diagramWidth > 0 && expanded.diagramHeight > 0) {
					diagramWidth = expanded.diagramWidth;
					diagramHeight = expanded.diagramHeight;
					panelWidth = `${expanded.panelWidth}px`;
					panelHeight = `${expanded.panelHeight}px`;
				}
			}
		}

		panelEl.style.width = panelWidth;
		panelEl.style.height = panelHeight;
		currentSvg.style.width = `${diagramWidth}px`;
		currentSvg.style.height = `${diagramHeight}px`;
		currentSvg.setAttribute('width', String(diagramWidth));
		currentSvg.setAttribute('height', String(diagramHeight));
	}

	onMount(() => {
		const handleResize = () => applyFit(zoomed);
		const handlePointerMove = (event: PointerEvent) => {
			if (!zoomed) return;
			if (compactBounds.right <= compactBounds.left) return;
			const inside =
				event.clientX >= compactBounds.left &&
				event.clientX <= compactBounds.right &&
				event.clientY >= compactBounds.top &&
				event.clientY <= compactBounds.bottom;
			if (!inside) zoomed = false;
		};
		const themeObserver = new MutationObserver(() => {
			void refreshTheme();
		});
		themeObserver.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['data-theme']
		});

		const resizeObserver =
			typeof ResizeObserver === 'undefined'
				? undefined
				: new ResizeObserver(() => applyFit(zoomed));
		if (resizeObserver) {
			if (panelEl) resizeObserver.observe(panelEl);
			if (viewportEl) resizeObserver.observe(viewportEl);
		}
		window.addEventListener('resize', handleResize);
		window.addEventListener('pointermove', handlePointerMove, true);

		return () => {
			themeObserver.disconnect();
			resizeObserver?.disconnect();
			window.removeEventListener('resize', handleResize);
			window.removeEventListener('pointermove', handlePointerMove, true);
		};
	});
</script>

<div
	bind:this={panelEl}
	use:panelInteractions
	class="mermaid-preview-panel fixed right-4 bottom-4 z-30 hidden w-[clamp(240px,25vw,400px)] rounded-xl border border-stone-200 bg-white/70 shadow-xl backdrop-blur-sm transition-[width,height] duration-200 ease-out motion-reduce:transition-none sm:block dark:border-stone-700 dark:bg-stone-900/70 print:hidden"
	role="region"
	aria-label="Mermaid preview"
>
	{#if invalid}
		<span
			class="absolute -top-2.5 -left-2.5 z-10 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs leading-none font-semibold shadow-sm"
			style="background: var(--md-error-fg); color: var(--md-error-bg);"
			role="img"
			aria-label={`Invalid Mermaid syntax: ${error}`}
			title={`Invalid Mermaid syntax: ${error}`}
		>
			!
		</span>
	{/if}

	<div
		bind:this={viewportEl}
		class="rounded-xl p-3 {zoomed
			? 'flex h-full flex-col justify-center'
			: 'max-h-[calc(60vh-2px)] overflow-x-hidden overflow-y-auto'}"
	>
		<div class="flex w-full flex-col items-center justify-center" class:min-h-24={!displayedSvg}>
			{#if !displayedSvg}
				<p class="text-center text-xs text-stone-400 dark:text-stone-500">
					Waiting for valid syntax…
				</p>
			{/if}
			<div bind:this={diagramHost} class="flex w-full justify-center">
				<!-- Mermaid renders with securityLevel "strict"; same markup as the inline widget. -->
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				{@html displayedSvg}
			</div>
		</div>
	</div>

	<span class="sr-only" role="status" aria-live="polite">{statusText}</span>
</div>
