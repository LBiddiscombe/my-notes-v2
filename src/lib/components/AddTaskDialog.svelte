<script lang="ts">
	import { onMount } from 'svelte';
	import { CalendarPlus, Loader2, X } from '@lucide/svelte';
	import { addTaskToJournal } from '#lib/db/tasks';
	import { showNotice } from '#lib/stores/notice.svelte';
	import { focusTrap } from '#lib/utils/focusTrap';
	import { formatJournalDate, shiftISODate, todayISO } from '#lib/utils/date';

	interface Props {
		onclose: () => void;
	}

	let { onclose }: Props = $props();

	const today = todayISO();
	let text = $state('');
	let date = $state(shiftISODate(today, 1));
	let busy = $state(false);
	let error = $state('');
	let inputEl = $state<HTMLInputElement | undefined>(undefined);

	onMount(() => {
		inputEl?.focus();
	});

	async function handleSubmit() {
		if (busy) return;
		busy = true;
		error = '';

		try {
			await addTaskToJournal(date, text);
			onclose();
			showNotice(`Added task to ${formatJournalDate(date)}`);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
			busy = false;
		}
	}
</script>

<svelte:window
	onkeydown={(event: KeyboardEvent) => {
		if (event.key === 'Escape') onclose();
	}}
/>

<div
	class="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-stone-950/25 p-4 backdrop-blur-sm sm:items-start sm:pt-[18vh]"
	role="presentation"
	onclick={(event) => {
		if (event.target === event.currentTarget) onclose();
	}}
>
	<div
		class="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl dark:border-stone-800 dark:bg-stone-900"
		role="dialog"
		aria-modal="true"
		aria-labelledby="add-task-title"
		use:focusTrap
	>
		<div class="mb-5 flex items-start justify-between gap-4">
			<div>
				<h2 id="add-task-title" class="font-sans text-lg font-semibold tracking-tight">Add Task</h2>
				<p class="mt-1 text-sm text-stone-500 dark:text-stone-400">
					The task is appended to that day's Journal Entry.
				</p>
			</div>
			<button
				type="button"
				class="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
				onclick={onclose}
				aria-label="Close"
			>
				<X size={18} strokeWidth={1.75} />
			</button>
		</div>

		<form
			onsubmit={(event) => {
				event.preventDefault();
				void handleSubmit();
			}}
		>
			<label
				class="block text-sm font-medium text-stone-700 dark:text-stone-300"
				for="add-task-text"
			>
				Task
			</label>
			<input
				id="add-task-text"
				bind:this={inputEl}
				bind:value={text}
				class="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm transition outline-none placeholder:text-stone-400 focus:border-stone-500 focus:ring-2 focus:ring-stone-500/15 dark:border-stone-700 dark:bg-stone-950 dark:placeholder:text-stone-600 dark:focus:border-stone-500"
				placeholder="e.g. Send the report"
				autocomplete="off"
			/>

			<label
				class="mt-4 block text-sm font-medium text-stone-700 dark:text-stone-300"
				for="add-task-date"
			>
				Journal day
			</label>
			<input
				id="add-task-date"
				type="date"
				bind:value={date}
				min={today}
				class="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm transition outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-500/15 dark:border-stone-700 dark:bg-stone-950 dark:focus:border-stone-500"
			/>

			{#if error}
				<p class="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>
			{/if}

			<div class="mt-6 flex items-center justify-end gap-2">
				<button
					type="button"
					class="rounded-xl px-4 py-2 text-sm font-medium text-stone-600 transition hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
					onclick={onclose}
				>
					Cancel
				</button>
				<button
					type="submit"
					disabled={busy}
					class="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
				>
					{#if busy}
						<Loader2 class="animate-spin" size={16} strokeWidth={2} />
						Adding…
					{:else}
						<CalendarPlus size={16} strokeWidth={2} />
						Add task
					{/if}
				</button>
			</div>
		</form>
	</div>
</div>
