<script lang="ts">
	import { resolve } from '$app/paths';
	import { CalendarDays, FileText } from '@lucide/svelte';
	import { parseJournalDate } from '#lib/utils/date';
	import { getNoteTitle } from '#lib/utils/search';
	import { isCarriedOver, isOverdue, type Task } from '#lib/utils/tasks';

	let {
		task,
		today,
		busy = false,
		ontoggle
	}: {
		task: Task;
		today: string;
		busy?: boolean;
		ontoggle: (task: Task) => void;
	} = $props();

	const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

	const href = $derived(
		task.note.kind === 'journal' && task.note.journalDate
			? resolve('/journal/[date]', { date: task.note.journalDate })
			: task.note.slug
				? resolve('/notes/[slug]', { slug: task.note.slug })
				: resolve('/notes')
	);
	const noteTitle = $derived(getNoteTitle(task.note));
	const overdue = $derived(isOverdue(task, today));
	const carried = $derived(isCarriedOver(task, today));

	function formatDate(iso: string): string {
		return iso === today ? 'today' : shortDate.format(parseJournalDate(iso));
	}

	function badgeClass(tone: 'danger' | 'warning' | 'success' | 'neutral'): string {
		if (tone === 'danger') return 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-300';
		if (tone === 'warning') {
			return 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300';
		}
		if (tone === 'success') {
			return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300';
		}
		return 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400';
	}
</script>

<li
	class="rounded-2xl border border-stone-200/90 bg-white/70 px-4 py-3 transition hover:border-stone-300 dark:border-stone-800 dark:bg-stone-900/50 dark:hover:border-stone-700"
>
	<div class="flex items-start gap-3">
		<input
			type="checkbox"
			class="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-stone-900 disabled:cursor-wait disabled:opacity-40 dark:accent-stone-100"
			checked={task.checked}
			disabled={busy}
			aria-label={`Mark “${task.text || 'task'}” as ${task.checked ? 'incomplete' : 'complete'}`}
			onchange={() => ontoggle(task)}
		/>

		<div class="min-w-0 flex-1">
			<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
				<a
					{href}
					class="text-sm leading-relaxed transition hover:underline hover:underline-offset-2 {task.checked
						? 'text-stone-400 line-through dark:text-stone-500'
						: 'text-stone-800 dark:text-stone-100'}"
				>
					{task.text || 'Empty task'}
				</a>

				{#if task.plannedDay}
					<span
						class="rounded-full px-2 py-0.5 text-[10px] font-medium {badgeClass(
							carried ? 'warning' : 'neutral'
						)}"
					>
						{carried ? 'Carried over · planned' : 'Planned'}
						{formatDate(task.plannedDay)}
					</span>
				{/if}

				{#if task.dueDate}
					<span
						class="rounded-full px-2 py-0.5 text-[10px] font-medium {badgeClass(
							overdue ? 'danger' : 'neutral'
						)}"
					>
						Due {formatDate(task.dueDate)}
					</span>
				{/if}

				{#if task.checked}
					<span class="rounded-full px-2 py-0.5 text-[10px] font-medium {badgeClass('success')}">
						Completed {task.completedDate ? formatDate(task.completedDate) : 'date unknown'}
					</span>
				{/if}
			</div>

			<div
				class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-stone-400 dark:text-stone-500"
			>
				<a
					{href}
					class="inline-flex min-w-0 items-center gap-1 transition hover:text-stone-600 dark:hover:text-stone-300"
				>
					{#if task.note.kind === 'journal'}
						<CalendarDays size={12} strokeWidth={1.8} class="shrink-0" />
					{:else}
						<FileText size={12} strokeWidth={1.8} class="shrink-0" />
					{/if}
					<span class="truncate">{noteTitle}</span>
				</a>

				{#each task.tags.slice(0, 3) as tag (tag)}
					<span>#{tag}</span>
				{/each}
				{#if task.tags.length > 3}
					<span>+{task.tags.length - 3}</span>
				{/if}
			</div>
		</div>
	</div>
</li>
