<script lang="ts">
	import {
		ArrowRight,
		Circle,
		CircleHelp,
		Hand,
		Maximize2,
		Minus,
		MousePointer2,
		Plus,
		Redo2,
		Square,
		StickyNote,
		Trash2,
		Type,
		Undo2
	} from '@lucide/svelte';
	import { onMount, untrack } from 'svelte';
	import { detectPlatform, modifierLabel } from '#lib/utils/shortcuts';
	import {
		INITIAL_WHITEBOARD_UI_STATE,
		WHITEBOARD_COLORS,
		WhiteboardEngine,
		type WhiteboardSource,
		type WhiteboardTheme,
		type WhiteboardTool,
		type WhiteboardUiState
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
	let engine: WhiteboardEngine | undefined;
	let ui = $state<WhiteboardUiState>(INITIAL_WHITEBOARD_UI_STATE);
	let helpMode = $state<'peek' | 'pinned' | null>(null);

	/** How long Meta/Control must be held before the shortcuts panel peeks through. */
	const HOLD_PEEK_DELAY_MS = 600;
	const platform = detectPlatform();
	const modifier = modifierLabel(platform);
	let holdTimer: ReturnType<typeof setTimeout> | undefined;
	let holdArmed = false;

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
	const keycapClass =
		'inline-flex min-w-4 items-center justify-center rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-sans text-[10px] font-medium text-stone-500 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-300';

	onMount(() => {
		const fontFamily = getComputedStyle(document.body).fontFamily || 'sans-serif';
		const created = new WhiteboardEngine({
			canvas: canvasEl,
			textarea: textareaEl,
			source: untrack(() => source),
			theme: untrack(() => theme),
			fontFamily,
			onChange: () => onchange(),
			onUiState: (state) => {
				ui = state;
			}
		});
		engine = created;
		created.start();
		ui = created.getUiState();
		created.focus();
		document.addEventListener('visibilitychange', handleVisibilityChange);

		return () => {
			clearHoldTimer();
			document.removeEventListener('visibilitychange', handleVisibilityChange);
			created.destroy();
			if (engine === created) engine = undefined;
		};
	});

	export function getSource(): WhiteboardSource {
		if (!engine) throw new Error('The whiteboard editor is not ready.');
		return engine.getSource();
	}

	export function hasContent(): boolean {
		return engine?.hasContent() ?? false;
	}

	export function exportPreview(): Promise<Blob | null> {
		return engine ? engine.exportPreview() : Promise.resolve(null);
	}

	export function focus(): void {
		engine?.focus();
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
		if (helpMode === 'peek') {
			helpMode = null;
		} else if (helpMode === 'pinned' && event.key === 'Escape') {
			event.preventDefault();
			helpMode = null;
			return;
		}
		engine?.handleKeydown(event);
	}

	function handleKeyup(event: KeyboardEvent) {
		if (event.key === 'Meta' || event.key === 'Control') {
			if (!event.metaKey && !event.ctrlKey) {
				cancelHold();
				if (helpMode === 'peek') helpMode = null;
			}
		}
		engine?.handleKeyup(event);
	}

	function handleWindowBlur() {
		cancelHold();
		if (helpMode === 'peek') helpMode = null;
	}

	function handleVisibilityChange() {
		if (document.visibilityState === 'hidden') handleWindowBlur();
	}

	function handleWindowPointerDown(event: PointerEvent) {
		if (helpMode !== 'pinned') return;
		const target = event.target as Node | null;
		if (!target) return;
		if (helpPanelEl?.contains(target) || helpButtonEl?.contains(target)) return;
		helpMode = null;
	}

	function toggleHelp() {
		cancelHold();
		helpMode = helpMode === 'pinned' ? null : 'pinned';
	}

	function clearBoard() {
		if (!engine) return;
		if (window.confirm('Clear the entire board?')) engine.clearBoard();
	}
</script>

<svelte:window
	onkeydown={handleKeydown}
	onkeyup={handleKeyup}
	onresize={() => engine?.resize()}
	onpointerdown={handleWindowPointerDown}
	onblur={handleWindowBlur}
/>

<div class="relative h-full w-full overflow-hidden">
	<canvas
		bind:this={canvasEl}
		class="block h-full w-full touch-none select-none"
		tabindex="0"
		aria-label="Whiteboard canvas. Use the toolbar on the left to add items."
		onpointerdown={(event) => engine?.handlePointerDown(event)}
		onpointermove={(event) => engine?.handlePointerMove(event)}
		onpointerup={(event) => engine?.handlePointerUp(event)}
		onpointercancel={(event) => engine?.handlePointerCancel(event)}
		ondblclick={(event) => engine?.handleDoubleClick(event)}
		onwheel={(event) => engine?.handleWheel(event)}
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
		oninput={() => engine?.handleEditorInput()}
		onblur={() => engine?.handleEditorBlur()}
		onkeydown={(event) => engine?.handleEditorKeydown(event)}></textarea>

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
				onclick={() => engine?.setTool(tool.id)}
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
			onclick={() => engine?.undo()}
		>
			<Undo2 size={16} strokeWidth={1.8} />
		</button>
		<button
			type="button"
			class={actionButtonClass}
			title="Redo (⌘⇧Z)"
			aria-label="Redo"
			disabled={!ui.canRedo}
			onclick={() => engine?.redo()}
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
			class="absolute z-20 flex w-[334px] max-w-[calc(100vw-16px)] items-center justify-center gap-1.5 rounded-xl border border-stone-200/80 bg-white/95 p-1.5 shadow-lg backdrop-blur dark:border-stone-800/80 dark:bg-stone-900/95"
			style:left="{ui.controls.left}px"
			style:top="{ui.controls.top}px"
			role="toolbar"
			aria-label="Selection properties"
		>
			{#if ui.controls.showColor}
				<div class="flex shrink-0 gap-1">
					{#each WHITEBOARD_COLORS as color (color.name)}
						<button
							type="button"
							class="h-6 w-6 rounded-full border-2 border-white p-0 shadow-sm transition hover:scale-110 dark:border-stone-900 {ui
								.controls.activeColor === color.fill.toLowerCase()
								? 'ring-2 ring-stone-900 dark:ring-stone-100'
								: 'ring-1 ring-stone-200 dark:ring-stone-700'}"
							style:background={color.fill}
							title={color.name}
							aria-label="Color: {color.name}"
							aria-pressed={ui.controls.activeColor === color.fill.toLowerCase()}
							onclick={() => engine?.setColor(color.fill)}
						></button>
					{/each}
				</div>
			{/if}
			{#if ui.controls.showColor && ui.controls.showFont}
				<span class="h-5 w-px shrink-0 bg-stone-200 dark:bg-stone-700"></span>
			{/if}
			{#if ui.controls.showFont}
				<div class="flex shrink-0 gap-1">
					<button
						type="button"
						class="grid h-6 w-6 place-items-center rounded-lg border border-stone-200 text-[11px] font-semibold text-stone-700 transition hover:border-stone-300 hover:bg-stone-200 hover:text-stone-950 dark:border-stone-700 dark:text-stone-200 dark:hover:border-stone-600 dark:hover:bg-stone-700 dark:hover:text-white"
						title="Smaller text"
						aria-label="Smaller text"
						onclick={() => engine?.adjustFontSize(-2)}
					>
						A−
					</button>
					<button
						type="button"
						class="grid h-6 w-6 place-items-center rounded-lg border border-stone-200 text-[11px] font-semibold text-stone-700 transition hover:border-stone-300 hover:bg-stone-200 hover:text-stone-950 dark:border-stone-700 dark:text-stone-200 dark:hover:border-stone-600 dark:hover:bg-stone-700 dark:hover:text-white"
						title="Larger text"
						aria-label="Larger text"
						onclick={() => engine?.adjustFontSize(2)}
					>
						A+
					</button>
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
				onclick={() => engine?.deleteSelected()}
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
			onclick={() => engine?.zoomBy(1 / 1.2)}
		>
			<Minus size={16} strokeWidth={1.8} />
		</button>
		<button
			type="button"
			class="min-w-12 rounded-lg px-1.5 py-1 text-xs font-semibold text-stone-700 transition hover:bg-stone-200 hover:text-stone-950 dark:text-stone-200 dark:hover:bg-stone-700 dark:hover:text-white"
			title="Fit to content"
			aria-label="Fit to content"
			onclick={() => engine?.fitToContent()}
		>
			{Math.round(ui.zoom * 100)}%
		</button>
		<button
			type="button"
			class={actionButtonClass}
			title="Zoom in"
			aria-label="Zoom in"
			onclick={() => engine?.zoomBy(1.2)}
		>
			<Plus size={16} strokeWidth={1.8} />
		</button>
		<span class="mx-0.5 h-5 w-px bg-stone-200 dark:bg-stone-700"></span>
		<button
			type="button"
			class={actionButtonClass}
			title="Fit to content"
			aria-label="Fit"
			onclick={() => engine?.fitToContent()}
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
