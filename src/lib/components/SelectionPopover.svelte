<script lang="ts">
	import {
		Bold,
		Check,
		Code,
		Copy,
		Highlighter,
		Italic,
		List,
		ListOrdered,
		ListTodo,
		LoaderCircle
	} from '@lucide/svelte';
	import type {
		InlineFormat,
		ListType,
		SelectionPopoverInfo
	} from '#lib/editor/selectionPopover/selectionCommands';

	interface Props {
		info: SelectionPopoverInfo;
		copying?: boolean;
		copied?: boolean;
		onformat: (format: InlineFormat) => void;
		onlist: (type: ListType) => void;
		oncopy: () => void;
	}

	let { info, copying = false, copied = false, onformat, onlist, oncopy }: Props = $props();

	const inlineActions: { format: InlineFormat; label: string; icon: typeof Bold }[] = [
		{ format: 'bold', label: 'Bold', icon: Bold },
		{ format: 'italic', label: 'Italic', icon: Italic },
		{ format: 'code', label: 'Inline code', icon: Code },
		{ format: 'highlight', label: 'Highlight', icon: Highlighter }
	];

	const listActions: { type: ListType; label: string; icon: typeof List }[] = [
		{ type: 'bullet', label: 'Bullet list', icon: List },
		{ type: 'numbered', label: 'Numbered list', icon: ListOrdered },
		{ type: 'task', label: 'Task list', icon: ListTodo }
	];

	const showInline = $derived(!info.inCodeBlock && info.canInline);
	const showLists = $derived(info.singleRange && !info.inCodeBlock && !info.touchesTable);
	const showCopy = $derived(info.singleRange);

	function buttonClass(active = false): string {
		return [
			'inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-lg px-1.5 text-sm transition disabled:opacity-50',
			active
				? 'bg-stone-200 text-stone-900 dark:bg-stone-700 dark:text-stone-50'
				: 'text-stone-500 hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100'
		].join(' ');
	}
</script>

<div
	class="flex max-w-[calc(100vw-1rem)] flex-wrap items-center gap-0.5 rounded-xl border border-stone-200 bg-white p-1 shadow-xl dark:border-stone-700 dark:bg-stone-900"
	role="toolbar"
	aria-label="Selection actions"
	tabindex="-1"
	onmousedown={(event) => event.preventDefault()}
>
	{#if showInline}
		<div class="flex items-center gap-0.5" role="group" aria-label="Text formatting">
			{#each inlineActions as action (action.format)}
				{@const Icon = action.icon}
				{@const active = info.inline[action.format]}
				<button
					type="button"
					class={buttonClass(active)}
					aria-label={action.label}
					title={action.label}
					aria-pressed={active}
					onclick={() => onformat(action.format)}
				>
					<Icon size={16} strokeWidth={2} />
				</button>
			{/each}
		</div>
	{/if}

	{#if showInline && showLists}
		<span class="mx-0.5 h-5 w-px bg-stone-200 dark:bg-stone-700" aria-hidden="true"></span>
	{/if}

	{#if showLists}
		<div class="flex items-center gap-0.5" role="group" aria-label="List type">
			{#each listActions as action (action.type)}
				{@const Icon = action.icon}
				{@const active = info.list === action.type}
				<button
					type="button"
					class={buttonClass(active)}
					aria-label={action.label}
					title={action.label}
					aria-pressed={active}
					onclick={() => onlist(action.type)}
				>
					<Icon size={16} strokeWidth={2} />
				</button>
			{/each}
		</div>
	{/if}

	{#if showCopy && (showInline || showLists)}
		<span class="mx-0.5 h-5 w-px bg-stone-200 dark:bg-stone-700" aria-hidden="true"></span>
	{/if}

	{#if showCopy}
		<button
			type="button"
			class={buttonClass(false)}
			aria-label="Copy as rich text"
			title={copied ? 'Copied' : 'Copy as rich text'}
			disabled={copying}
			onclick={oncopy}
		>
			{#if copying}
				<LoaderCircle class="animate-spin" size={16} strokeWidth={2} />
			{:else if copied}
				<Check size={16} strokeWidth={2} />
				<span class="text-xs font-medium">Copied</span>
			{:else}
				<Copy size={16} strokeWidth={2} />
			{/if}
		</button>
	{/if}
</div>
