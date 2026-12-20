<script lang="ts">
	import {
		AlignCenter,
		AlignLeft,
		AlignRight,
		ArrowDown,
		ArrowLeft,
		ArrowRight,
		ArrowUp,
		Check,
		ChevronDown,
		Columns2PlusRight,
		Copy,
		Minus,
		Rows2PlusBottom,
		Rows2PlusTop,
		TableColumnsSplit,
		TableRowsSplit
	} from '@lucide/svelte';
	import type { TableTarget } from '#lib/noteSyntax';
	import type { TableAction } from '#lib/editor/tableActions';

	interface Props {
		info: TableTarget;
		onaction: (action: TableAction) => void;
	}

	let { info, onaction }: Props = $props();
	let rootEl: HTMLDivElement | undefined;
	let openMenu = $state<'row' | 'column' | 'align' | null>(null);

	const table = $derived(info.table);
	const isBody = $derived(info.lineKind === 'body' && info.bodyRow !== null);
	const canInsertAbove = $derived(isBody);
	const canDeleteRow = $derived(isBody);
	const canDuplicateRow = $derived(isBody);
	const canMoveRowUp = $derived(isBody && (info.bodyRow ?? 0) > 0);
	const canMoveRowDown = $derived(isBody && (info.bodyRow ?? 0) < table.body.length - 1);
	const canDeleteColumn = $derived(table.columns > 1);
	const canMoveColumnLeft = $derived(info.column > 0);
	const canMoveColumnRight = $derived(info.column < table.columns - 1);
	const currentAlignment = $derived(table.alignments[info.column] ?? 'default');

	const alignments = [
		{ alignment: 'default', label: 'Default', icon: Minus },
		{ alignment: 'left', label: 'Left', icon: AlignLeft },
		{ alignment: 'center', label: 'Center', icon: AlignCenter },
		{ alignment: 'right', label: 'Right', icon: AlignRight }
	] as const;

	$effect(() => {
		if (!openMenu) return;
		const onPointerDown = (event: PointerEvent) => {
			if (!rootEl || !(event.target instanceof Node)) return;
			if (!rootEl.contains(event.target)) openMenu = null;
		};
		window.addEventListener('pointerdown', onPointerDown, true);
		return () => window.removeEventListener('pointerdown', onPointerDown, true);
	});

	function buttonClass(active = false): string {
		return [
			'inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-lg px-1.5 text-sm transition disabled:opacity-40',
			active
				? 'bg-stone-200 text-stone-900 dark:bg-stone-700 dark:text-stone-50'
				: 'text-stone-500 hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100'
		].join(' ');
	}

	function menuItemClass(): string {
		return 'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-stone-700 transition hover:bg-stone-100 disabled:opacity-40 dark:text-stone-200 dark:hover:bg-stone-800';
	}

	function run(action: TableAction) {
		openMenu = null;
		onaction(action);
	}

	function toggleMenu(menu: 'row' | 'column' | 'align') {
		openMenu = openMenu === menu ? null : menu;
	}
</script>

<div
	bind:this={rootEl}
	class="flex max-w-[calc(100vw-1rem)] flex-wrap items-center gap-0.5 rounded-xl border border-stone-200 bg-white p-1 shadow-xl dark:border-stone-700 dark:bg-stone-900"
	role="toolbar"
	aria-label="Table actions"
	tabindex="-1"
	onmousedown={(event) => event.preventDefault()}
>
	<button
		type="button"
		class={buttonClass()}
		aria-label="Insert row below"
		title="Insert row below"
		onclick={() => run({ type: 'insertRow', where: 'below' })}
	>
		<Rows2PlusBottom size={16} strokeWidth={2} />
	</button>
	<button
		type="button"
		class={buttonClass()}
		aria-label="Insert column right"
		title="Insert column right"
		onclick={() => run({ type: 'insertColumn', side: 'right' })}
	>
		<Columns2PlusRight size={16} strokeWidth={2} />
	</button>
	<button
		type="button"
		class={buttonClass()}
		aria-label="Delete row"
		title="Delete row"
		disabled={!canDeleteRow}
		onclick={() => run({ type: 'deleteRow' })}
	>
		<TableRowsSplit size={16} strokeWidth={2} />
	</button>
	<button
		type="button"
		class={buttonClass()}
		aria-label="Delete column"
		title="Delete column"
		disabled={!canDeleteColumn}
		onclick={() => run({ type: 'deleteColumn' })}
	>
		<TableColumnsSplit size={16} strokeWidth={2} />
	</button>

	<span class="mx-0.5 h-5 w-px bg-stone-200 dark:bg-stone-700" aria-hidden="true"></span>

	<div class="relative">
		<button
			type="button"
			class={`${buttonClass(openMenu === 'row')} px-2 text-xs font-medium`}
			aria-label="Row actions"
			aria-haspopup="menu"
			aria-expanded={openMenu === 'row'}
			title="Row actions"
			onclick={() => toggleMenu('row')}
		>
			Row
			<ChevronDown size={14} strokeWidth={2} />
		</button>
		{#if openMenu === 'row'}
			<div
				class="absolute top-full left-0 z-50 mt-1 min-w-44 rounded-xl border border-stone-200 bg-white p-1 shadow-xl dark:border-stone-700 dark:bg-stone-900"
				role="menu"
				aria-label="Row actions"
			>
				<button
					type="button"
					class={menuItemClass()}
					role="menuitem"
					disabled={!canInsertAbove}
					onclick={() => run({ type: 'insertRow', where: 'above' })}
				>
					<Rows2PlusTop size={15} strokeWidth={2} />
					Insert row above
				</button>
				<button
					type="button"
					class={menuItemClass()}
					role="menuitem"
					onclick={() => run({ type: 'insertRow', where: 'below' })}
				>
					<Rows2PlusBottom size={15} strokeWidth={2} />
					Insert row below
				</button>
				<button
					type="button"
					class={menuItemClass()}
					role="menuitem"
					disabled={!canDuplicateRow}
					onclick={() => run({ type: 'duplicateRow' })}
				>
					<Copy size={15} strokeWidth={2} />
					Duplicate row
				</button>
				<button
					type="button"
					class={menuItemClass()}
					role="menuitem"
					disabled={!canMoveRowUp}
					onclick={() => run({ type: 'moveRow', direction: -1 })}
				>
					<ArrowUp size={15} strokeWidth={2} />
					Move row up
				</button>
				<button
					type="button"
					class={menuItemClass()}
					role="menuitem"
					disabled={!canMoveRowDown}
					onclick={() => run({ type: 'moveRow', direction: 1 })}
				>
					<ArrowDown size={15} strokeWidth={2} />
					Move row down
				</button>
				<button
					type="button"
					class={menuItemClass()}
					role="menuitem"
					disabled={!canDeleteRow}
					onclick={() => run({ type: 'deleteRow' })}
				>
					<TableRowsSplit size={15} strokeWidth={2} />
					Delete row
				</button>
			</div>
		{/if}
	</div>

	<div class="relative">
		<button
			type="button"
			class={`${buttonClass(openMenu === 'column')} px-2 text-xs font-medium`}
			aria-label="Column actions"
			aria-haspopup="menu"
			aria-expanded={openMenu === 'column'}
			title="Column actions"
			onclick={() => toggleMenu('column')}
		>
			Column
			<ChevronDown size={14} strokeWidth={2} />
		</button>
		{#if openMenu === 'column'}
			<div
				class="absolute top-full left-0 z-50 mt-1 min-w-48 rounded-xl border border-stone-200 bg-white p-1 shadow-xl dark:border-stone-700 dark:bg-stone-900"
				role="menu"
				aria-label="Column actions"
			>
				<button
					type="button"
					class={menuItemClass()}
					role="menuitem"
					onclick={() => run({ type: 'insertColumn', side: 'left' })}
				>
					<ArrowLeft size={15} strokeWidth={2} />
					Insert column left
				</button>
				<button
					type="button"
					class={menuItemClass()}
					role="menuitem"
					onclick={() => run({ type: 'insertColumn', side: 'right' })}
				>
					<ArrowRight size={15} strokeWidth={2} />
					Insert column right
				</button>
				<button
					type="button"
					class={menuItemClass()}
					role="menuitem"
					disabled={!canMoveColumnLeft}
					onclick={() => run({ type: 'moveColumn', direction: -1 })}
				>
					<ArrowLeft size={15} strokeWidth={2} />
					Move column left
				</button>
				<button
					type="button"
					class={menuItemClass()}
					role="menuitem"
					disabled={!canMoveColumnRight}
					onclick={() => run({ type: 'moveColumn', direction: 1 })}
				>
					<ArrowRight size={15} strokeWidth={2} />
					Move column right
				</button>
				<button
					type="button"
					class={menuItemClass()}
					role="menuitem"
					disabled={!canDeleteColumn}
					onclick={() => run({ type: 'deleteColumn' })}
				>
					<TableColumnsSplit size={15} strokeWidth={2} />
					Delete column
				</button>
			</div>
		{/if}
	</div>

	<div class="relative">
		<button
			type="button"
			class={`${buttonClass(openMenu === 'align')} px-2 text-xs font-medium`}
			aria-label="Column alignment"
			aria-haspopup="menu"
			aria-expanded={openMenu === 'align'}
			title="Column alignment"
			onclick={() => toggleMenu('align')}
		>
			Align
			<ChevronDown size={14} strokeWidth={2} />
		</button>
		{#if openMenu === 'align'}
			<div
				class="absolute top-full right-0 z-50 mt-1 min-w-36 rounded-xl border border-stone-200 bg-white p-1 shadow-xl dark:border-stone-700 dark:bg-stone-900"
				role="menu"
				aria-label="Column alignment"
			>
				{#each alignments as entry (entry.alignment)}
					{@const Icon = entry.icon}
					<button
						type="button"
						class={menuItemClass()}
						role="menuitemradio"
						aria-checked={currentAlignment === entry.alignment}
						onclick={() => run({ type: 'setAlignment', alignment: entry.alignment })}
					>
						<Icon size={15} strokeWidth={2} />
						<span class="flex-1">{entry.label}</span>
						{#if currentAlignment === entry.alignment}
							<Check size={15} strokeWidth={2} />
						{/if}
					</button>
				{/each}
			</div>
		{/if}
	</div>
</div>
