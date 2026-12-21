<script lang="ts">
	import {
		AlignVerticalJustifyCenter,
		AlignVerticalJustifyEnd,
		AlignVerticalJustifyStart,
		ArrowDown,
		ArrowRight,
		ArrowUp,
		BringToFront,
		Circle,
		CircleHelp,
		Hand,
		Layers,
		Maximize2,
		Minus,
		MousePointer2,
		Plus,
		Redo2,
		SendToBack,
		Square,
		StickyNote,
		TextAlignCenter,
		TextAlignEnd,
		TextAlignStart,
		Trash2,
		Type,
		Undo2
	} from '@lucide/svelte';
	import { onMount, untrack } from 'svelte';
	import { detectPlatform, modifierLabel } from '#lib/utils/shortcuts';
	import {
		CanvasWhiteboardMeasurer,
		DEFAULT_CONTROLS_HEIGHT,
		DEFAULT_CONTROLS_WIDTH,
		WHITEBOARD_COLORS,
		WhiteboardCanvasRenderer,
		WhiteboardDomInput,
		WhiteboardSession,
		WhiteboardTextOverlay,
		deriveWhiteboardChrome,
		exportWhiteboardPng,
		isTransparentWhiteboardFill,
		updateWhiteboardControlsAnchor,
		whiteboardSelectionKey,
		type WhiteboardChromeState,
		type WhiteboardCommand,
		type WhiteboardControlsAnchor,
		type WhiteboardLayerCommand,
		type WhiteboardScene,
		type WhiteboardSource,
		type WhiteboardTextAlign,
		type WhiteboardTheme,
		type WhiteboardTool,
		type WhiteboardVerticalAlign
	} from '#lib/whiteboards';

	interface Props {
		source: WhiteboardSource;
		theme: WhiteboardTheme;
		onchange: () => void;
	}

	let { source, theme, onchange }: Props = $props();

	let canvasEl: HTMLCanvasElement;
	let textareaEl: HTMLTextAreaElement;
	let helpPanelEl = $state<HTMLDivElement>();
	let helpButtonEl = $state<HTMLButtonElement>();
	let alignMenuEl = $state<HTMLDivElement>();
	let layerMenuEl = $state<HTMLDivElement>();
	let fontMenuEl = $state<HTMLDivElement>();
	let alignButtonEl = $state<HTMLButtonElement>();
	let layerButtonEl = $state<HTMLButtonElement>();
	let fontButtonEl = $state<HTMLButtonElement>();
	let session: WhiteboardSession | undefined;
	let renderer: WhiteboardCanvasRenderer | undefined;
	let domInput: WhiteboardDomInput | undefined;
	let overlay: WhiteboardTextOverlay | undefined;
	let unsubscribe: (() => void) | undefined;
	let fontFamily = 'sans-serif';
	let scene = $state<WhiteboardScene | null>(null);
	let controlsWidth = $state(DEFAULT_CONTROLS_WIDTH);
	let controlsHeight = $state(DEFAULT_CONTROLS_HEIGHT);
	let controlsAnchor: WhiteboardControlsAnchor | null = null;
	let ui = $derived(
		deriveWhiteboardChrome(scene, { width: controlsWidth, height: controlsHeight }, controlsAnchor)
	);
	let colorSwatches = $derived(
		ui.controls.noFillEnabled
			? WHITEBOARD_COLORS
			: WHITEBOARD_COLORS.filter((color) => !isTransparentWhiteboardFill(color.fill))
	);
	let helpMode = $state<'peek' | 'pinned' | null>(null);
	let openFlyout = $state<'align' | 'layer' | 'font' | null>(null);

	/** How long Meta/Control must be held before the shortcuts panel peeks through. */
	const HOLD_PEEK_DELAY_MS = 600;
	const platform = detectPlatform();
	const modifier = modifierLabel(platform);
	let holdTimer: ReturnType<typeof setTimeout> | undefined;
	let holdArmed = false;
	let lastSelectionKey = '';
	let lastTool: WhiteboardTool = 'select';

	const tools: Array<{
		id: WhiteboardTool;
		label: string;
		shortcut: string;
		icon: typeof MousePointer2;
	}> = [
		{ id: 'select', label: 'Select', shortcut: 'V', icon: MousePointer2 },
		{ id: 'hand', label: 'Pan', shortcut: 'H', icon: Hand },
		{ id: 'note', label: 'Sticky note', shortcut: 'N', icon: StickyNote },
		{ id: 'rect', label: 'Rectangle', shortcut: 'R', icon: Square },
		{ id: 'ellipse', label: 'Ellipse', shortcut: 'O', icon: Circle },
		{ id: 'text', label: 'Text', shortcut: 'T', icon: Type },
		{ id: 'arrow', label: 'Arrow', shortcut: 'A', icon: ArrowRight }
	];

	const textAlignOptions: Array<{
		value: WhiteboardTextAlign;
		label: string;
		icon: typeof TextAlignStart;
	}> = [
		{ value: 'left', label: 'Align left', icon: TextAlignStart },
		{ value: 'center', label: 'Align centre', icon: TextAlignCenter },
		{ value: 'right', label: 'Align right', icon: TextAlignEnd }
	];

	const verticalAlignOptions: Array<{
		value: WhiteboardVerticalAlign;
		label: string;
		icon: typeof AlignVerticalJustifyStart;
	}> = [
		{ value: 'top', label: 'Align top', icon: AlignVerticalJustifyStart },
		{ value: 'middle', label: 'Align middle', icon: AlignVerticalJustifyCenter },
		{ value: 'bottom', label: 'Align bottom', icon: AlignVerticalJustifyEnd }
	];

	const fontSizes = [12, 16, 20, 24, 32, 48, 64, 96];

	const layerActions: Array<{
		command: WhiteboardLayerCommand;
		label: string;
		icon: typeof SendToBack;
		disabled: (controls: WhiteboardChromeState['controls']) => boolean;
	}> = [
		{
			command: 'toBack',
			label: 'Send to back',
			icon: SendToBack,
			disabled: (controls) => !controls.canSendToBack
		},
		{
			command: 'backward',
			label: 'Send backward',
			icon: ArrowDown,
			disabled: (controls) => !controls.canSendBackward
		},
		{
			command: 'forward',
			label: 'Bring forward',
			icon: ArrowUp,
			disabled: (controls) => !controls.canBringForward
		},
		{
			command: 'toFront',
			label: 'Bring to front',
			icon: BringToFront,
			disabled: (controls) => !controls.canBringToFront
		}
	];

	const shortcuts: Array<{ keys: string[]; description: string }> = [
		{ keys: ['V'], description: 'Select' },
		{ keys: ['H', 'Space'], description: 'Pan view' },
		{ keys: ['N', 'R', 'O', 'T'], description: 'Note / rectangle / ellipse / text' },
		{ keys: ['A'], description: 'Arrow (drag item to item)' },
		{ keys: ['Double-click'], description: 'Edit text / new note' },
		{ keys: ['Backspace'], description: 'Delete selection' },
		{ keys: ['⌘Z', '⌘⇧Z'], description: 'Undo / redo' },
		{ keys: ['⌘D'], description: 'Duplicate' },
		{ keys: ['⌘C', '⌘X', '⌘V'], description: 'Copy / cut / paste' },
		{ keys: ['Alt', 'Drag'], description: 'Move / resize without grid snap' },
		{ keys: ['Wheel'], description: 'Zoom (mouse) · Pan (trackpad)' },
		{ keys: ['Pinch'], description: 'Zoom (trackpad)' },
		{ keys: ['Right-drag'], description: 'Pan with right drag' }
	];

	const toolButtonBaseClass =
		'grid h-9 w-9 place-items-center rounded-lg transition focus-visible:ring-2 focus-visible:ring-stone-400 focus-visible:outline-none dark:focus-visible:ring-stone-500';
	const toolButtonClass =
		'text-stone-600 hover:bg-stone-200 hover:text-stone-950 dark:text-stone-300 dark:hover:bg-stone-700 dark:hover:text-white';
	const activeToolButtonClass =
		'bg-stone-900 text-stone-50 shadow-sm hover:bg-stone-700 hover:text-stone-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300 dark:hover:text-stone-900';
	const actionButtonClass =
		'grid h-8 w-8 place-items-center rounded-lg text-stone-600 transition hover:bg-stone-200 hover:text-stone-950 focus-visible:ring-2 focus-visible:ring-stone-400 focus-visible:outline-none disabled:opacity-40 disabled:hover:bg-transparent dark:text-stone-300 dark:hover:bg-stone-700 dark:hover:text-white dark:focus-visible:ring-stone-500';
	const popoverButtonBaseClass =
		'grid shrink-0 place-items-center rounded-lg transition focus-visible:ring-2 focus-visible:ring-stone-400 focus-visible:outline-none disabled:opacity-40 disabled:hover:bg-transparent dark:focus-visible:ring-stone-500';
	const popoverButtonClass = `${popoverButtonBaseClass} h-6 w-6 text-stone-600 hover:bg-stone-200 hover:text-stone-950 dark:text-stone-300 dark:hover:bg-stone-700 dark:hover:text-white`;
	const activePopoverButtonClass = `${popoverButtonBaseClass} h-6 w-6 bg-stone-900 text-stone-50 shadow-sm hover:bg-stone-700 hover:text-stone-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300 dark:hover:text-stone-900`;
	const flyoutButtonClass = `${popoverButtonBaseClass} h-7 w-7 text-stone-600 hover:bg-stone-200 hover:text-stone-950 dark:text-stone-300 dark:hover:bg-stone-700 dark:hover:text-white`;
	const activeFlyoutButtonClass = `${popoverButtonBaseClass} h-7 w-7 bg-stone-900 text-stone-50 shadow-sm hover:bg-stone-700 hover:text-stone-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300 dark:hover:text-stone-900`;
	const fontTriggerBaseClass = `${popoverButtonBaseClass} h-6 min-w-6 px-1.5 text-[11px] font-semibold`;
	const fontTriggerClass = `${fontTriggerBaseClass} text-stone-600 hover:bg-stone-200 hover:text-stone-950 dark:text-stone-300 dark:hover:bg-stone-700 dark:hover:text-white`;
	const activeFontTriggerClass = `${fontTriggerBaseClass} bg-stone-900 text-stone-50 shadow-sm hover:bg-stone-700 hover:text-stone-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300 dark:hover:text-stone-900`;
	const flyoutClass =
		'absolute z-30 flex gap-1 rounded-xl border border-stone-200/80 bg-white p-1.5 shadow-xl dark:border-stone-800/80 dark:bg-stone-900';
	const keycapClass =
		'inline-flex min-w-4 items-center justify-center rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-sans text-[10px] font-medium text-stone-500 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-300';

	onMount(() => {
		const resolvedFontFamily = getComputedStyle(document.body).fontFamily || 'sans-serif';
		fontFamily = resolvedFontFamily;
		const measurer = new CanvasWhiteboardMeasurer();
		const createdSession = new WhiteboardSession({
			source: untrack(() => source),
			fontFamily: resolvedFontFamily,
			textMeasurer: measurer
		});
		session = createdSession;
		const createdRenderer = new WhiteboardCanvasRenderer({
			canvas: canvasEl,
			session: createdSession,
			theme: untrack(() => theme),
			fontFamily: resolvedFontFamily
		});
		renderer = createdRenderer;
		const createdOverlay = new WhiteboardTextOverlay({
			textarea: textareaEl,
			canvas: canvasEl,
			session: createdSession,
			theme: untrack(() => theme),
			fontFamily: resolvedFontFamily,
			textMeasurer: measurer
		});
		overlay = createdOverlay;
		const input = new WhiteboardDomInput({ canvas: canvasEl, session: createdSession });
		domInput = input;

		unsubscribe = createdSession.subscribe({
			onDocumentCommit: () => onchange(),
			onViewChange: (nextScene) => {
				controlsAnchor = updateWhiteboardControlsAnchor(controlsAnchor, nextScene);
				const nextSelectionKey = whiteboardSelectionKey(nextScene);
				if (nextScene.tool !== lastTool || nextSelectionKey !== lastSelectionKey) {
					lastTool = nextScene.tool;
					lastSelectionKey = nextSelectionKey;
					openFlyout = null;
				}
				scene = nextScene;
				createdRenderer.render(nextScene);
				createdOverlay.sync(nextScene);
				input.syncCursor(nextScene);
			}
		});

		createdRenderer.start();
		createdSession.dispatch({ type: 'command', command: { type: 'fit' } });
		const initialScene = createdSession.getScene();
		controlsAnchor = updateWhiteboardControlsAnchor(controlsAnchor, initialScene);
		lastTool = initialScene.tool;
		lastSelectionKey = whiteboardSelectionKey(initialScene);
		input.syncCursor(initialScene);
		canvasEl.focus({ preventScroll: true });
		document.addEventListener('visibilitychange', handleVisibilityChange);

		if (typeof document !== 'undefined' && document.fonts) {
			const fonts = document.fonts;
			void fonts.ready.then(() => {
				if (session === createdSession) createdRenderer.render(createdSession.getScene());
			});
		}

		return () => {
			clearHoldTimer();
			document.removeEventListener('visibilitychange', handleVisibilityChange);
			unsubscribe?.();
			unsubscribe = undefined;
			createdRenderer.destroy();
			createdOverlay.destroy();
			input.destroy();
			if (session === createdSession) session = undefined;
			if (renderer === createdRenderer) renderer = undefined;
			if (overlay === createdOverlay) overlay = undefined;
			if (domInput === input) domInput = undefined;
		};
	});

	export function getSource(): WhiteboardSource {
		if (!session) throw new Error('The whiteboard editor is not ready.');
		return session.getSource();
	}

	export function hasContent(): boolean {
		return session?.hasContent() ?? false;
	}

	export function exportPreview(): Promise<Blob | null> {
		return session ? exportWhiteboardPng(session.getSource(), fontFamily) : Promise.resolve(null);
	}

	export function focus(): void {
		if (!session) return;
		canvasEl.focus({ preventScroll: true });
	}

	function clearHoldTimer() {
		clearTimeout(holdTimer);
		holdTimer = undefined;
	}

	function cancelHold() {
		holdArmed = false;
		clearHoldTimer();
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Meta' || event.key === 'Control') {
			if (!event.repeat && !holdArmed && helpMode === null) {
				holdArmed = true;
				clearHoldTimer();
				holdTimer = setTimeout(() => {
					holdTimer = undefined;
					if (!holdArmed || helpMode !== null) return;
					helpMode = 'peek';
				}, HOLD_PEEK_DELAY_MS);
			}
			return;
		}

		if (holdArmed) cancelHold();
		if (openFlyout && event.key === 'Escape') {
			event.preventDefault();
			const trigger =
				openFlyout === 'align'
					? alignButtonEl
					: openFlyout === 'layer'
						? layerButtonEl
						: fontButtonEl;
			openFlyout = null;
			trigger?.focus();
			return;
		}
		if (helpMode === 'peek') {
			helpMode = null;
		} else if (helpMode === 'pinned' && event.key === 'Escape') {
			event.preventDefault();
			helpMode = null;
			return;
		}
		domInput?.keyDown(event);
	}

	function handleKeyup(event: KeyboardEvent) {
		if (event.key === 'Meta' || event.key === 'Control') {
			if (!event.metaKey && !event.ctrlKey) {
				cancelHold();
				if (helpMode === 'peek') helpMode = null;
			}
		}
		domInput?.keyUp(event);
	}

	function handleWindowBlur() {
		cancelHold();
		if (helpMode === 'peek') helpMode = null;
	}

	function handleVisibilityChange() {
		if (document.visibilityState === 'hidden') handleWindowBlur();
	}

	function handleWindowPointerDown(event: PointerEvent) {
		const target = event.target as Node | null;
		if (!target) return;
		if (openFlyout) {
			const menu =
				openFlyout === 'align' ? alignMenuEl : openFlyout === 'layer' ? layerMenuEl : fontMenuEl;
			if (!menu?.contains(target)) openFlyout = null;
		}
		if (helpMode !== 'pinned') return;
		if (helpPanelEl?.contains(target) || helpButtonEl?.contains(target)) return;
		helpMode = null;
	}

	function toggleFlyout(flyout: 'align' | 'layer' | 'font') {
		openFlyout = openFlyout === flyout ? null : flyout;
	}

	function handleCanvasPointerDown(event: PointerEvent) {
		openFlyout = null;
		domInput?.pointerDown(event);
	}

	function observeControlsSize(node: HTMLElement) {
		const update = () => {
			controlsWidth = Math.max(1, Math.round(node.offsetWidth));
			controlsHeight = Math.max(1, Math.round(node.offsetHeight));
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(node);
		return {
			destroy() {
				observer.disconnect();
			}
		};
	}

	function toggleHelp() {
		cancelHold();
		helpMode = helpMode === 'pinned' ? null : 'pinned';
	}

	function runCommand(command: WhiteboardCommand) {
		session?.dispatch({ type: 'command', command });
	}

	function clearBoard() {
		if (!session) return;
		if (window.confirm('Clear the entire board?')) runCommand({ type: 'clearBoard' });
	}
</script>

<svelte:window
	onkeydown={handleKeydown}
	onkeyup={handleKeyup}
	onresize={() => renderer?.resize()}
	onpointerdown={handleWindowPointerDown}
	onblur={handleWindowBlur}
/>

<div class="relative h-full w-full overflow-hidden">
	<canvas
		bind:this={canvasEl}
		class="block h-full w-full touch-none select-none"
		tabindex="0"
		aria-label="Whiteboard canvas. Use the toolbar on the left to add items."
		onpointerdown={handleCanvasPointerDown}
		onpointermove={(event) => domInput?.pointerMove(event)}
		onpointerup={(event) => domInput?.pointerUp(event)}
		onpointercancel={(event) => domInput?.pointerCancel(event)}
		ondblclick={(event) => domInput?.doubleClick(event)}
		onwheel={(event) => domInput?.wheel(event)}
		oncontextmenu={(event) => event.preventDefault()}
	></canvas>

	<textarea
		bind:this={textareaEl}
		class="absolute z-20 m-0 resize-none overflow-hidden rounded-md border-none bg-transparent p-0 outline-none"
		aria-label="Edit whiteboard text"
		spellcheck="false"
		autocapitalize="off"
		autocomplete="off"
		style="display: none"
		oninput={() => overlay?.handleInput()}
		onblur={() => overlay?.handleBlur()}
		onkeydown={(event) => overlay?.handleKeydown(event)}></textarea>

	<div
		class="absolute top-1/2 left-3 z-10 flex -translate-y-1/2 flex-col gap-1 rounded-2xl border border-stone-200/80 bg-white/90 p-1.5 shadow-lg backdrop-blur dark:border-stone-800/80 dark:bg-stone-900/90"
		role="toolbar"
		aria-label="Tools"
	>
		{#each tools as tool (tool.id)}
			<button
				type="button"
				class="{toolButtonBaseClass} {ui.tool === tool.id
					? activeToolButtonClass
					: toolButtonClass}"
				title="{tool.label} ({tool.shortcut})"
				aria-label={tool.label}
				aria-pressed={ui.tool === tool.id}
				onclick={() => runCommand({ type: 'setTool', tool: tool.id })}
			>
				<tool.icon size={20} strokeWidth={2} />
			</button>
		{/each}
	</div>

	<div
		class="absolute top-3 right-3 z-10 flex items-center gap-1 rounded-xl border border-stone-200/80 bg-white/90 p-1 shadow-lg backdrop-blur dark:border-stone-800/80 dark:bg-stone-900/90"
	>
		<button
			type="button"
			class={actionButtonClass}
			title="Undo (⌘Z)"
			aria-label="Undo"
			disabled={!ui.canUndo}
			onclick={() => runCommand({ type: 'undo' })}
		>
			<Undo2 size={16} strokeWidth={1.8} />
		</button>
		<button
			type="button"
			class={actionButtonClass}
			title="Redo (⌘⇧Z)"
			aria-label="Redo"
			disabled={!ui.canRedo}
			onclick={() => runCommand({ type: 'redo' })}
		>
			<Redo2 size={16} strokeWidth={1.8} />
		</button>
		<span class="mx-0.5 h-5 w-px bg-stone-200 dark:bg-stone-700"></span>
		<button
			type="button"
			class="{actionButtonClass} hover:text-red-600 dark:hover:text-red-300"
			title="Clear the board"
			aria-label="Clear board"
			onclick={clearBoard}
		>
			<Trash2 size={16} strokeWidth={1.8} />
		</button>
	</div>

	{#if ui.controls.visible}
		<div
			class="absolute z-20 flex w-max max-w-[calc(100vw-16px)] flex-wrap items-center justify-center gap-1.5 rounded-xl border border-stone-200/80 bg-white/95 p-1.5 shadow-lg backdrop-blur dark:border-stone-800/80 dark:bg-stone-900/95"
			style:left="{ui.controls.left}px"
			style:top="{ui.controls.top}px"
			role="toolbar"
			aria-label="Selection properties"
			use:observeControlsSize
		>
			{#if ui.controls.showColor}
				<div class="flex shrink-0 gap-1">
					{#each colorSwatches as color (color.name)}
						{@const noFill = isTransparentWhiteboardFill(color.fill)}
						<button
							type="button"
							class="h-6 w-6 rounded-full border-2 border-white p-0 shadow-sm transition hover:scale-110 dark:border-stone-900 {ui
								.controls.activeColor === color.fill.toLowerCase()
								? 'ring-2 ring-stone-900 dark:ring-stone-100'
								: 'ring-1 ring-stone-200 dark:ring-stone-700'}"
							style:background={noFill
								? 'linear-gradient(135deg, transparent 42%, #a8a29e 42%, #a8a29e 58%, transparent 58%)'
								: color.fill}
							title={noFill ? 'No fill' : color.name}
							aria-label="Color: {noFill ? 'No fill' : color.name}"
							aria-pressed={ui.controls.activeColor === color.fill.toLowerCase()}
							onclick={() => runCommand({ type: 'setColor', color: color.fill })}
						></button>
					{/each}
				</div>
			{/if}
			{#if ui.controls.showColor && ui.controls.showFont}
				<span class="h-5 w-px shrink-0 bg-stone-200 dark:bg-stone-700"></span>
			{/if}
			{#if ui.controls.showFont}
				<div bind:this={fontMenuEl} class="relative shrink-0">
					<button
						bind:this={fontButtonEl}
						type="button"
						class={openFlyout === 'font' ? activeFontTriggerClass : fontTriggerClass}
						title="Font size"
						aria-label={ui.controls.activeFontSize
							? `Font size: ${ui.controls.activeFontSize}`
							: 'Font size'}
						aria-haspopup="true"
						aria-expanded={openFlyout === 'font'}
						aria-controls="whiteboard-font-flyout"
						onclick={() => toggleFlyout('font')}
					>
						{ui.controls.activeFontSize ?? '–'}
					</button>
					{#if openFlyout === 'font'}
						<div
							id="whiteboard-font-flyout"
							role="group"
							aria-label="Font size"
							class="{flyoutClass} left-0 flex-col {ui.controls.top < 100
								? 'top-full mt-2'
								: 'bottom-full mb-2'}"
						>
							<div class="flex items-center gap-1">
								<button
									type="button"
									class={flyoutButtonClass}
									title="Smaller text"
									aria-label="Smaller text"
									onclick={() => runCommand({ type: 'adjustFontSize', delta: -2 })}
								>
									A−
								</button>
								<span
									class="min-w-8 flex-1 text-center text-xs font-semibold text-stone-700 dark:text-stone-200"
								>
									{ui.controls.activeFontSize ?? 'Mixed'}
								</span>
								<button
									type="button"
									class={flyoutButtonClass}
									title="Larger text"
									aria-label="Larger text"
									onclick={() => runCommand({ type: 'adjustFontSize', delta: 2 })}
								>
									A+
								</button>
							</div>
							<span class="h-px w-full bg-stone-200 dark:bg-stone-700"></span>
							<div class="grid grid-cols-4 gap-1">
								{#each fontSizes as size (size)}
									<button
										type="button"
										class="{ui.controls.activeFontSize === size
											? activeFlyoutButtonClass
											: flyoutButtonClass} text-xs font-semibold"
										title="Font size {size}"
										aria-label="Font size {size}"
										aria-pressed={ui.controls.activeFontSize === size}
										onclick={() => runCommand({ type: 'setFontSize', size })}
									>
										{size}
									</button>
								{/each}
							</div>
						</div>
					{/if}
				</div>
				<span class="h-5 w-px shrink-0 bg-stone-200 dark:bg-stone-700"></span>
				<div bind:this={alignMenuEl} class="relative shrink-0">
					<button
						bind:this={alignButtonEl}
						type="button"
						class={openFlyout === 'align' ? activePopoverButtonClass : popoverButtonClass}
						title="Text alignment"
						aria-label="Text alignment"
						aria-haspopup="true"
						aria-expanded={openFlyout === 'align'}
						aria-controls="whiteboard-align-flyout"
						onclick={() => toggleFlyout('align')}
					>
						<TextAlignCenter size={15} strokeWidth={1.8} />
					</button>
					{#if openFlyout === 'align'}
						<div
							id="whiteboard-align-flyout"
							role="group"
							aria-label="Text alignment"
							class="{flyoutClass} left-1/2 -translate-x-1/2 flex-col {ui.controls.top < 100
								? 'top-full mt-2'
								: 'bottom-full mb-2'}"
						>
							<div class="flex gap-1">
								{#each textAlignOptions as option (option.value)}
									<button
										type="button"
										class={ui.controls.activeTextAlign === option.value
											? activeFlyoutButtonClass
											: flyoutButtonClass}
										title={option.label}
										aria-label={option.label}
										aria-pressed={ui.controls.activeTextAlign === option.value}
										onclick={() => runCommand({ type: 'setTextAlign', align: option.value })}
									>
										<option.icon size={15} strokeWidth={1.8} />
									</button>
								{/each}
							</div>
							<span class="h-px w-full bg-stone-200 dark:bg-stone-700"></span>
							<div class="flex gap-1">
								{#each verticalAlignOptions as option (option.value)}
									<button
										type="button"
										class={ui.controls.verticalAlignEnabled &&
										ui.controls.activeVerticalAlign === option.value
											? activeFlyoutButtonClass
											: flyoutButtonClass}
										title={option.label}
										aria-label={option.label}
										aria-pressed={ui.controls.verticalAlignEnabled &&
											ui.controls.activeVerticalAlign === option.value}
										disabled={!ui.controls.verticalAlignEnabled}
										onclick={() => runCommand({ type: 'setVerticalAlign', align: option.value })}
									>
										<option.icon size={15} strokeWidth={1.8} />
									</button>
								{/each}
							</div>
						</div>
					{/if}
				</div>
				<div bind:this={layerMenuEl} class="relative shrink-0">
					<button
						bind:this={layerButtonEl}
						type="button"
						class={openFlyout === 'layer' ? activePopoverButtonClass : popoverButtonClass}
						title="Layer"
						aria-label="Layer"
						aria-haspopup="true"
						aria-expanded={openFlyout === 'layer'}
						aria-controls="whiteboard-layer-flyout"
						onclick={() => toggleFlyout('layer')}
					>
						<Layers size={15} strokeWidth={1.8} />
					</button>
					{#if openFlyout === 'layer'}
						<div
							id="whiteboard-layer-flyout"
							role="group"
							aria-label="Layer"
							class="{flyoutClass} left-1/2 -translate-x-1/2 flex-row items-center {ui.controls
								.top < 100
								? 'top-full mt-2'
								: 'bottom-full mb-2'}"
						>
							{#each layerActions as action (action.command)}
								<button
									type="button"
									class={flyoutButtonClass}
									title={action.label}
									aria-label={action.label}
									disabled={action.disabled(ui.controls)}
									onclick={() => runCommand({ type: 'moveLayer', command: action.command })}
								>
									<action.icon size={15} strokeWidth={1.8} />
								</button>
							{/each}
						</div>
					{/if}
				</div>
			{/if}
			{#if ui.controls.showColor || ui.controls.showFont}
				<span class="h-5 w-px shrink-0 bg-stone-200 dark:bg-stone-700"></span>
			{/if}
			<button
				type="button"
				class="grid h-6 w-6 shrink-0 place-items-center rounded-lg text-stone-500 transition hover:bg-red-50 hover:text-red-600 dark:text-stone-400 dark:hover:bg-red-950/40 dark:hover:text-red-300"
				title="Delete selection"
				aria-label="Delete selection"
				onclick={() => runCommand({ type: 'deleteSelection' })}
			>
				<Trash2 size={14} strokeWidth={1.8} />
			</button>
		</div>
	{/if}

	<div
		class="absolute right-3 bottom-3 z-10 flex items-center gap-1 rounded-xl border border-stone-200/80 bg-white/90 p-1 shadow-lg backdrop-blur dark:border-stone-800/80 dark:bg-stone-900/90"
	>
		<button
			type="button"
			class={actionButtonClass}
			title="Zoom out"
			aria-label="Zoom out"
			onclick={() => runCommand({ type: 'zoom', factor: 1 / 1.2 })}
		>
			<Minus size={16} strokeWidth={1.8} />
		</button>
		<button
			type="button"
			class="min-w-12 rounded-lg px-1.5 py-1 text-xs font-semibold text-stone-700 transition hover:bg-stone-200 hover:text-stone-950 dark:text-stone-200 dark:hover:bg-stone-700 dark:hover:text-white"
			title="Fit to content"
			aria-label="Fit to content"
			onclick={() => runCommand({ type: 'fit' })}
		>
			{Math.round(ui.zoom * 100)}%
		</button>
		<button
			type="button"
			class={actionButtonClass}
			title="Zoom in"
			aria-label="Zoom in"
			onclick={() => runCommand({ type: 'zoom', factor: 1.2 })}
		>
			<Plus size={16} strokeWidth={1.8} />
		</button>
		<span class="mx-0.5 h-5 w-px bg-stone-200 dark:bg-stone-700"></span>
		<button
			type="button"
			class={actionButtonClass}
			title="Fit to content"
			aria-label="Fit"
			onclick={() => runCommand({ type: 'fit' })}
		>
			<Maximize2 size={15} strokeWidth={1.8} />
		</button>
	</div>

	<div class="absolute bottom-3 left-3 z-10">
		<button
			bind:this={helpButtonEl}
			type="button"
			class="grid h-9 w-9 place-items-center rounded-full border border-stone-200/80 bg-white/90 text-stone-600 shadow-sm transition hover:bg-stone-200 hover:text-stone-950 focus-visible:ring-2 focus-visible:ring-stone-400 focus-visible:outline-none dark:border-stone-800/80 dark:bg-stone-900/90 dark:text-stone-300 dark:hover:bg-stone-700 dark:hover:text-white dark:focus-visible:ring-stone-500"
			title="Keyboard shortcuts"
			aria-label="Help"
			aria-expanded={helpMode !== null}
			aria-controls="whiteboard-help"
			onclick={toggleHelp}
		>
			<CircleHelp size={18} strokeWidth={1.8} />
		</button>

		{#if helpMode}
			<div
				bind:this={helpPanelEl}
				id="whiteboard-help"
				class="absolute bottom-12 left-0 w-72 rounded-2xl border border-stone-200/80 bg-white p-4 shadow-xl dark:border-stone-800/80 dark:bg-stone-900 {helpMode ===
				'peek'
					? 'pointer-events-none'
					: ''}"
				role="dialog"
				aria-label="Keyboard shortcuts"
				tabindex="-1"
			>
				<h3 class="font-heading text-sm font-semibold">Keyboard shortcuts</h3>
				<p class="mt-1 text-xs text-stone-500 dark:text-stone-400">
					{#if helpMode === 'peek'}
						Release {modifier} to close.
					{:else}
						Hold {modifier} anywhere to peek at these while you work.
					{/if}
				</p>
				<dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
					{#each shortcuts as shortcut (shortcut.description)}
						<dt class="flex flex-wrap gap-1">
							{#each shortcut.keys as key (key)}
								<kbd class={keycapClass}>{key}</kbd>
							{/each}
						</dt>
						<dd class="text-stone-500 dark:text-stone-400">{shortcut.description}</dd>
					{/each}
				</dl>
			</div>
		{/if}
	</div>
</div>
