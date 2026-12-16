<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { X } from '@lucide/svelte';
	import { focusTrap } from '#lib/utils/focusTrap';
	import {
		detectPlatform,
		modifierLabel,
		resolveShortcut,
		shortcutSections
	} from '#lib/utils/shortcuts';
	import { SHORTCUTS_PANEL_OPEN_EVENT } from '#lib/utils/shortcutsPanel';

	/** How long Meta/Control must be held before the shortcuts panel peeks through. */
	const HOLD_PEEK_DELAY_MS = 600;

	type PanelMode = 'peek' | 'pinned' | null;

	let mode = $state<PanelMode>(null);
	let dialogEl = $state<HTMLDivElement>();

	const platform = detectPlatform();
	const modifier = modifierLabel(platform);
	const sections = shortcutSections.map((section) => ({
		...section,
		rows: section.rows.map((row) => resolveShortcut(row, platform))
	}));

	const keycapClass =
		'inline-flex min-w-4 items-center justify-center rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-sans text-[10px] font-medium text-stone-500 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-300';

	let holdTimer: ReturnType<typeof setTimeout> | undefined;
	let holdArmed = false;

	function clearHoldTimer() {
		clearTimeout(holdTimer);
		holdTimer = undefined;
	}

	function cancelHold() {
		holdArmed = false;
		clearHoldTimer();
	}

	function hasModalDialog() {
		return Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
	}

	async function openPinned() {
		cancelHold();
		mode = 'pinned';
		await tick();
		dialogEl?.querySelector<HTMLButtonElement>('button')?.focus();
	}

	function closePinned() {
		if (mode === 'pinned') mode = null;
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Meta' || event.key === 'Control') {
			if (event.repeat || holdArmed || mode !== null) return;
			if (hasModalDialog()) return;

			holdArmed = true;
			clearHoldTimer();
			holdTimer = setTimeout(() => {
				holdTimer = undefined;
				if (!holdArmed || mode !== null || hasModalDialog()) return;
				mode = 'peek';
			}, HOLD_PEEK_DELAY_MS);
			return;
		}

		if (holdArmed) cancelHold();
		if (mode === 'peek') {
			mode = null;
			return;
		}
		if (mode === 'pinned' && event.key === 'Escape') {
			event.preventDefault();
			closePinned();
		}
	}

	function handleKeyup(event: KeyboardEvent) {
		if (event.key !== 'Meta' && event.key !== 'Control') return;
		if (event.metaKey || event.ctrlKey) return;

		cancelHold();
		if (mode === 'peek') mode = null;
	}

	function handleBlur() {
		cancelHold();
		if (mode === 'peek') mode = null;
	}

	function handleVisibilityChange() {
		if (document.visibilityState === 'hidden') handleBlur();
	}

	function handleOpenEvent() {
		void openPinned();
	}

	onMount(() => {
		window.addEventListener('keydown', handleKeydown);
		window.addEventListener('keyup', handleKeyup);
		window.addEventListener('blur', handleBlur);
		window.addEventListener(SHORTCUTS_PANEL_OPEN_EVENT, handleOpenEvent);
		document.addEventListener('visibilitychange', handleVisibilityChange);

		return () => {
			window.removeEventListener('keydown', handleKeydown);
			window.removeEventListener('keyup', handleKeyup);
			window.removeEventListener('blur', handleBlur);
			window.removeEventListener(SHORTCUTS_PANEL_OPEN_EVENT, handleOpenEvent);
			document.removeEventListener('visibilitychange', handleVisibilityChange);
			clearHoldTimer();
		};
	});
</script>

{#snippet panelContent()}
	<div class="flex items-start justify-between gap-4">
		<div>
			<h2 id="shortcuts-title" class="font-sans text-lg font-semibold tracking-tight">
				Keyboard shortcuts
			</h2>
			<p class="mt-1 text-sm text-stone-500 dark:text-stone-400">
				{#if mode === 'peek'}
					Release {modifier} to close.
				{:else}
					Hold {modifier} anywhere to peek at these while you work.
				{/if}
			</p>
		</div>
		{#if mode === 'pinned'}
			<button
				type="button"
				class="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
				onclick={closePinned}
				aria-label="Close shortcuts"
			>
				<X size={18} strokeWidth={1.75} />
			</button>
		{/if}
	</div>

	<div class="mt-5 space-y-6">
		{#each sections as section (section.id)}
			<section aria-labelledby={`shortcuts-${section.id}`}>
				<h3
					id={`shortcuts-${section.id}`}
					class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase dark:text-stone-500"
				>
					{section.title}
				</h3>
				<div class="mt-2.5 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
					{#each section.rows as row (row.action)}
						<div class="flex items-center justify-between gap-4 text-[13px] leading-5">
							<span class="min-w-0 text-stone-600 dark:text-stone-300">{row.action}</span>
							<span class="flex shrink-0 flex-wrap items-center justify-end gap-1">
								{#if row.kind === 'type'}
									<span class="text-[11px] text-stone-400 italic dark:text-stone-500">type</span>
									<kbd class={keycapClass}>{row.text}</kbd>
								{:else}
									{#each row.combos as combo, index (index)}
										{#if index > 0}
											<span class="px-0.5 text-xs text-stone-300 dark:text-stone-600">/</span>
										{/if}
										<span class="inline-flex items-center gap-0.5">
											{#each combo as key, keyIndex (keyIndex)}
												<kbd class={keycapClass}>{key}</kbd>
											{/each}
										</span>
									{/each}
								{/if}
							</span>
						</div>
					{/each}
				</div>
			</section>
		{/each}
	</div>
{/snippet}

{#if mode === 'pinned'}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-stone-950/25 p-4 backdrop-blur-sm sm:items-start sm:pt-[12vh]"
		role="presentation"
		onclick={(event) => {
			if (event.target === event.currentTarget) closePinned();
		}}
	>
		<div
			bind:this={dialogEl}
			class="max-h-[calc(100dvh-2rem)] w-full max-w-3xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl outline-none sm:p-6 dark:border-stone-800 dark:bg-stone-900"
			role="dialog"
			aria-modal="true"
			aria-labelledby="shortcuts-title"
			tabindex="-1"
			use:focusTrap
		>
			{@render panelContent()}
		</div>
	</div>
{:else if mode === 'peek'}
	<div
		class="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-stone-950/25 p-4 backdrop-blur-sm sm:items-start sm:pt-[12vh]"
		role="presentation"
	>
		<div
			class="max-h-[calc(100dvh-2rem)] w-full max-w-3xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6 dark:border-stone-800 dark:bg-stone-900"
			role="dialog"
			aria-labelledby="shortcuts-title"
		>
			{@render panelContent()}
		</div>
	</div>
{/if}
