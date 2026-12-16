<script lang="ts">
	import { CalendarClock, CalendarDays, FileText } from '@lucide/svelte';
	import { noteHref, noteTitle as titleOfNote } from '#lib/utils/noteSummary';
	import { parseJournalDate } from '#lib/utils/date';
	import { isCarriedOver, isOverdue, type Task } from '#lib/utils/tasks';

	let {
		task,
		today,
		busy = false,
		cooling = false,
		ontoggle,
		ondue,
		oncompleted,
		onreschedule
	}: {
		task: Task;
		today: string;
		busy?: boolean;
		cooling?: boolean;
		ontoggle: (task: Task) => void;
		ondue: (task: Task, date: string | null) => void | Promise<void>;
		oncompleted: (task: Task, date: string | null) => void | Promise<void>;
		onreschedule: (task: Task, date: string) => void | Promise<void>;
	} = $props();

	let editing = $state(false);
	let moveDate = $state('');

	$effect(() => {
		if (cooling) editing = false;
	});

	const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

	const href = $derived(noteHref(task.note));
	const title = $derived(titleOfNote(task.note));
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

	async function handleMove() {
		if (!moveDate || busy) return;
		await onreschedule(task, moveDate);
		editing = false;
	}
</script>

<li
	data-cooling={cooling ? 'true' : undefined}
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
				{#if cooling}
					<span
						class="min-w-0 text-sm leading-relaxed wrap-anywhere {task.checked
							? 'text-stone-400 line-through dark:text-stone-500'
							: 'text-stone-800 dark:text-stone-100'}"
					>
						{task.text || 'Empty task'}
					</span>
				{:else}
					<a
						{href}
						class="min-w-0 text-sm leading-relaxed wrap-anywhere transition hover:underline hover:underline-offset-2 {task.checked
							? 'text-stone-400 line-through dark:text-stone-500'
							: 'text-stone-800 dark:text-stone-100'}"
					>
						{task.text || 'Empty task'}
					</a>
				{/if}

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

				{#if carried && !cooling}
					<button
						type="button"
						class="text-[10px] font-medium text-amber-700 underline-offset-2 transition hover:underline dark:text-amber-300"
						onclick={() => (editing = true)}
					>
						Reschedule
					</button>
				{/if}
			</div>

			<div
				class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-stone-400 dark:text-stone-500"
			>
				{#if cooling}
					<span class="inline-flex min-w-0 items-center gap-1 text-stone-400 dark:text-stone-500">
						{#if task.note.kind === 'journal'}
							<CalendarDays size={12} strokeWidth={1.8} class="shrink-0" />
						{:else}
							<FileText size={12} strokeWidth={1.8} class="shrink-0" />
						{/if}
						<span class="truncate">{title}</span>
					</span>
				{:else}
					<a
						{href}
						class="inline-flex min-w-0 items-center gap-1 transition hover:text-stone-600 dark:hover:text-stone-300"
					>
						{#if task.note.kind === 'journal'}
							<CalendarDays size={12} strokeWidth={1.8} class="shrink-0" />
						{:else}
							<FileText size={12} strokeWidth={1.8} class="shrink-0" />
						{/if}
						<span class="truncate">{title}</span>
					</a>
				{/if}

				{#each task.tags.slice(0, 3) as tag (tag)}
					<span>#{tag}</span>
				{/each}
				{#if task.tags.length > 3}
					<span>+{task.tags.length - 3}</span>
				{/if}
			</div>
		</div>

		{#if !cooling}
			<button
				type="button"
				class="-mr-1 shrink-0 rounded-md p-2 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 disabled:opacity-40 dark:hover:bg-stone-800 dark:hover:text-stone-200"
				aria-label={`Edit dates for “${task.text || 'task'}”`}
				aria-expanded={editing}
				disabled={busy}
				onclick={() => (editing = !editing)}
			>
				<CalendarClock size={15} strokeWidth={1.8} />
			</button>
		{/if}
	</div>

	{#if editing && !cooling}
		<div
			class="mt-3 rounded-xl border border-stone-200 bg-stone-50/80 p-3 sm:pl-10 dark:border-stone-800 dark:bg-stone-950/60"
		>
			<div class="flex flex-wrap items-end gap-x-4 gap-y-3">
				<label class="flex flex-col gap-1">
					<span class="text-[10px] font-semibold tracking-[0.12em] text-stone-400 uppercase">
						Due date
					</span>
					<span class="flex items-center gap-1.5">
						<input
							type="date"
							value={task.dueDate ?? ''}
							disabled={busy}
							onchange={(event) => void ondue(task, event.currentTarget.value || null)}
							class="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs text-stone-700 outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-500/15 disabled:opacity-50 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
						/>
						{#if task.dueDate}
							<button
								type="button"
								class="text-[10px] text-stone-500 transition hover:text-stone-800 disabled:opacity-40 dark:text-stone-400 dark:hover:text-stone-100"
								disabled={busy}
								onclick={() => void ondue(task, null)}
							>
								Clear
							</button>
						{/if}
					</span>
				</label>

				{#if task.checked}
					<label class="flex flex-col gap-1">
						<span class="text-[10px] font-semibold tracking-[0.12em] text-stone-400 uppercase">
							Completed date
						</span>
						<span class="flex items-center gap-1.5">
							<input
								type="date"
								value={task.completedDate ?? ''}
								disabled={busy}
								onchange={(event) => void oncompleted(task, event.currentTarget.value || null)}
								class="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs text-stone-700 outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-500/15 disabled:opacity-50 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
							/>
							{#if task.completedDate}
								<button
									type="button"
									class="text-[10px] text-stone-500 transition hover:text-stone-800 disabled:opacity-40 dark:text-stone-400 dark:hover:text-stone-100"
									disabled={busy}
									onclick={() => void oncompleted(task, null)}
								>
									Clear
								</button>
							{/if}
						</span>
					</label>
				{/if}

				{#if carried}
					<label class="flex flex-col gap-1">
						<span class="text-[10px] font-semibold tracking-[0.12em] text-stone-400 uppercase">
							Move to Journal day
						</span>
						<span class="flex items-center gap-1.5">
							<input
								type="date"
								bind:value={moveDate}
								min={today}
								disabled={busy}
								class="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs text-stone-700 outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-500/15 disabled:opacity-50 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
							/>
							<button
								type="button"
								class="rounded-lg bg-stone-900 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
								disabled={busy || !moveDate}
								onclick={() => void handleMove()}
							>
								Move task
							</button>
						</span>
					</label>
				{/if}
			</div>

			<div class="mt-3 flex justify-end">
				<button
					type="button"
					class="text-[10px] font-medium text-stone-500 transition hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-100"
					onclick={() => (editing = false)}
				>
					Done
				</button>
			</div>
		</div>
	{/if}
</li>
