<script lang="ts">
	import { resolve } from '$app/paths';
	import { CalendarDays, CheckSquare, Plus } from '@lucide/svelte';
	import AddTaskDialog from '#lib/components/AddTaskDialog.svelte';
	import TaskRow from '#lib/components/TaskRow.svelte';
	import { saveNoteMarkdown } from '#lib/db/notes';
	import { rescheduleTask } from '#lib/db/tasks';
	import { notesState } from '#lib/stores/notes.svelte';
	import { showNotice } from '#lib/stores/notice.svelte';
	import {
		setTaskCompletedDate,
		setTaskDueDate,
		toggleTask as toggleTaskEdit
	} from '#lib/noteSyntax';
	import { formatJournalDate, todayISO } from '#lib/utils/date';
	import {
		collectTasks,
		filterTasksByTags,
		getCompletedTasks,
		getNoDateTasks,
		getTaskTags,
		groupTasksForToday,
		groupUpcomingTasks,
		type CompletedRange,
		type Task,
		type UpcomingTaskGroup
	} from '#lib/utils/tasks';

	type TaskFilter = 'today' | 'upcoming' | 'no-date' | 'completed';

	const tabs: Array<{ id: TaskFilter; label: string }> = [
		{ id: 'today', label: 'Today' },
		{ id: 'upcoming', label: 'Upcoming' },
		{ id: 'no-date', label: 'No date' },
		{ id: 'completed', label: 'Completed' }
	];

	const completedRanges: Array<{ id: CompletedRange; label: string }> = [
		{ id: 'any', label: 'Any time' },
		{ id: '7', label: 'Last 7 days' },
		{ id: '30', label: 'Last 30 days' }
	];

	const today = todayISO();

	let filter = $state<TaskFilter>('today');
	let activeTags = $state<string[]>([]);
	let showCompleted = $state(false);
	let completedRange = $state<CompletedRange>('any');
	let busyKey = $state<string | null>(null);
	let showAddTask = $state(false);

	const allTasks = $derived(collectTasks(notesState.notes));
	const tagOptions = $derived([...new Set([...getTaskTags(allTasks), ...activeTags])].sort());
	const filteredTasks = $derived(filterTasksByTags(allTasks, activeTags));
	const todayGroups = $derived(
		groupTasksForToday(filteredTasks, today, { includeCompleted: showCompleted })
	);
	const upcomingGroups = $derived(
		groupUpcomingTasks(filteredTasks, today, { includeCompleted: showCompleted })
	);
	const noDateTasks = $derived(getNoDateTasks(filteredTasks));
	const completedTasks = $derived(getCompletedTasks(filteredTasks, completedRange, today));

	const todayCount = $derived(
		todayGroups.overdue.length +
			todayGroups.dueToday.length +
			todayGroups.plannedToday.length +
			todayGroups.carriedOver.length +
			todayGroups.completedToday.length
	);
	const upcomingCount = $derived(
		upcomingGroups.reduce((total, group) => total + group.tasks.length, 0)
	);
	const todayVisibleCount = $derived(todayCount + upcomingCount);
	const counts = $derived<Record<TaskFilter, number>>({
		today: todayVisibleCount,
		upcoming: upcomingCount,
		'no-date': noDateTasks.length,
		completed: completedTasks.length
	});

	const openCount = $derived(filteredTasks.filter((task) => !task.checked).length);
	const completedTotal = $derived(filteredTasks.filter((task) => task.checked).length);
	const isEmpty = $derived(
		filter === 'today'
			? todayVisibleCount === 0
			: filter === 'upcoming'
				? upcomingCount === 0
				: filter === 'no-date'
					? noDateTasks.length === 0
					: completedTasks.length === 0
	);

	function toggleTag(tag: string) {
		activeTags = activeTags.includes(tag)
			? activeTags.filter((item) => item !== tag)
			: [...activeTags, tag];
	}

	async function updateTask(task: Task, change: (markdown: string) => string) {
		if (task.note.id === undefined || busyKey !== null) return;

		busyKey = task.key;
		try {
			await saveNoteMarkdown(task.note.id, change(task.note.markdown));
		} catch (cause) {
			showNotice(cause instanceof Error ? cause.message : String(cause));
		} finally {
			busyKey = null;
		}
	}

	function toggleTask(task: Task) {
		return updateTask(task, (markdown) => toggleTaskEdit(markdown, task.taskIndex).markdown);
	}

	function setDue(task: Task, date: string | null) {
		return updateTask(task, (markdown) => setTaskDueDate(markdown, task.taskIndex, date).markdown);
	}

	function setCompleted(task: Task, date: string | null) {
		return updateTask(
			task,
			(markdown) => setTaskCompletedDate(markdown, task.taskIndex, date).markdown
		);
	}

	async function reschedule(task: Task, date: string) {
		if (busyKey !== null) return;

		busyKey = task.key;
		try {
			await rescheduleTask(task, date);
			showNotice(`Moved task to ${formatJournalDate(date)}`);
		} catch (cause) {
			showNotice(cause instanceof Error ? cause.message : String(cause));
		} finally {
			busyKey = null;
		}
	}

	function sectionCountLabel(count: number): string {
		return `${count} ${count === 1 ? 'task' : 'tasks'}`;
	}
</script>

{#snippet taskSection(title: string, tasks: Task[], tone: 'danger' | 'neutral')}
	{#if tasks.length > 0}
		<section class="mt-7 first:mt-0">
			<div class="flex items-baseline justify-between gap-3">
				<h2
					class="text-[11px] font-semibold tracking-[0.16em] uppercase {tone === 'danger'
						? 'text-red-500 dark:text-red-400'
						: 'text-stone-400 dark:text-stone-500'}"
				>
					{title}
				</h2>
				<span class="text-[11px] text-stone-400 dark:text-stone-500">
					{sectionCountLabel(tasks.length)}
				</span>
			</div>
			<ul class="mt-3 space-y-2">
				{#each tasks as item (item.key)}
					<TaskRow
						task={item}
						{today}
						busy={busyKey === item.key}
						ontoggle={toggleTask}
						ondue={setDue}
						oncompleted={setCompleted}
						onreschedule={reschedule}
					/>
				{/each}
			</ul>
		</section>
	{/if}
{/snippet}

<svelte:head>
	<title>Tasks · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-10">
		<div class="flex flex-wrap items-end justify-between gap-4">
			<div>
				<p class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Planner</p>
				<h1 class="mt-1 font-serif text-3xl font-semibold tracking-tight">Tasks</h1>
				<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
					{openCount} open {openCount === 1 ? 'task' : 'tasks'} · {completedTotal} completed
				</p>
			</div>
			<div class="flex shrink-0 items-center gap-2">
				<button
					type="button"
					class="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-medium text-stone-50 shadow-sm transition hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
					onclick={() => (showAddTask = true)}
				>
					<Plus size={14} strokeWidth={2.2} />
					Add task
				</button>
				<a
					href={resolve('/journal/[date]', { date: today })}
					class="inline-flex items-center gap-2 rounded-xl border border-stone-200 px-3.5 py-2 text-xs font-medium text-stone-600 transition hover:bg-stone-100 dark:border-stone-800 dark:text-stone-300 dark:hover:bg-stone-900"
				>
					<CalendarDays size={14} strokeWidth={2} />
					Today's Journal
				</a>
			</div>
		</div>

		<div
			class="mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 dark:border-stone-800"
		>
			<div class="flex flex-wrap gap-1" aria-label="Task filters">
				{#each tabs as tab (tab.id)}
					<button
						type="button"
						aria-pressed={filter === tab.id}
						class="-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition {filter ===
						tab.id
							? 'border-stone-900 text-stone-900 dark:border-stone-100 dark:text-stone-100'
							: 'border-transparent text-stone-400 hover:text-stone-700 dark:text-stone-500 dark:hover:text-stone-300'}"
						onclick={() => (filter = tab.id)}
					>
						{tab.label}
						<span
							class="rounded-full px-1.5 py-0.5 text-[10px] {filter === tab.id
								? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
								: 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400'}"
						>
							{counts[tab.id]}
						</span>
					</button>
				{/each}
			</div>

			<div class="flex items-center gap-2 pb-1.5">
				{#if filter === 'today' || filter === 'upcoming'}
					<button
						type="button"
						aria-pressed={showCompleted}
						class="rounded-full border px-2.5 py-1 text-[11px] font-medium transition {showCompleted
							? 'border-stone-900 bg-stone-900 text-stone-50 dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900'
							: 'border-stone-200 text-stone-500 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-900'}"
						onclick={() => (showCompleted = !showCompleted)}
					>
						{showCompleted ? 'Hide completed' : 'Show completed'}
					</button>
				{/if}
			</div>
		</div>

		{#if tagOptions.length > 0}
			<div class="mt-4 flex flex-wrap items-center gap-1.5">
				<button
					type="button"
					class="rounded-full px-2.5 py-1 text-[11px] font-medium transition {activeTags.length ===
					0
						? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
						: 'border border-stone-200 text-stone-500 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-900'}"
					onclick={() => (activeTags = [])}
				>
					All tags
				</button>
				{#each tagOptions as tag (tag)}
					<button
						type="button"
						aria-pressed={activeTags.includes(tag)}
						class="rounded-full px-2.5 py-1 text-[11px] font-medium transition {activeTags.includes(
							tag
						)
							? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
							: 'border border-stone-200 text-stone-500 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-900'}"
						onclick={() => toggleTag(tag)}
					>
						#{tag}
					</button>
				{/each}
			</div>
		{/if}

		{#if filter === 'completed'}
			<div class="mt-5 flex flex-wrap items-center gap-1.5">
				<span class="text-[10px] font-semibold tracking-[0.12em] text-stone-400 uppercase">
					Completed
				</span>
				{#each completedRanges as range (range.id)}
					<button
						type="button"
						aria-pressed={completedRange === range.id}
						class="rounded-full px-2.5 py-1 text-[11px] font-medium transition {completedRange ===
						range.id
							? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
							: 'border border-stone-200 text-stone-500 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-900'}"
						onclick={() => (completedRange = range.id)}
					>
						{range.label}
					</button>
				{/each}
			</div>
		{/if}

		<div class="mt-6">
			{#if notesState.loading}
				<div
					class="rounded-2xl border border-dashed border-stone-200 px-6 py-10 text-sm text-stone-400 dark:border-stone-800"
				>
					Loading tasks…
				</div>
			{:else if allTasks.length === 0}
				<div
					class="rounded-3xl border border-dashed border-stone-300 bg-white/50 px-6 py-14 text-center dark:border-stone-700 dark:bg-stone-900/40"
				>
					<div
						class="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
					>
						<CheckSquare size={20} strokeWidth={1.7} />
					</div>
					<h2 class="mt-4 font-serif text-xl font-semibold">No tasks yet</h2>
					<p class="mx-auto mt-1 max-w-sm text-sm text-stone-500 dark:text-stone-400">
						Write a Markdown checkbox such as <code class="text-xs">- [ ] Send the report</code> in
						a Page Note or Journal Entry. Add <code class="text-xs">@due(2026-12-11)</code> for a Due
						Date.
					</p>
				</div>
			{:else if isEmpty}
				<div
					class="rounded-2xl border border-dashed border-stone-200 px-6 py-10 text-center text-sm text-stone-400 dark:border-stone-800"
				>
					{#if filter === 'today'}
						Nothing is due, planned, or coming up.
					{:else if filter === 'upcoming'}
						No tasks have a future Due Date or Planned Day.
					{:else if filter === 'no-date'}
						Every open task has a date.
					{:else}
						No completed tasks in this timeframe.
					{/if}
				</div>
			{:else if filter === 'today'}
				{@render taskSection('Overdue', todayGroups.overdue, 'danger')}
				{@render taskSection('Due today', todayGroups.dueToday, 'neutral')}
				{@render taskSection('Planned today', todayGroups.plannedToday, 'neutral')}
				{@render taskSection('Carried over', todayGroups.carriedOver, 'neutral')}
				{#if upcomingGroups.length > 0}
					<div
						class="mt-8 flex items-baseline justify-between gap-3 border-t border-stone-200 pt-6 dark:border-stone-800"
					>
						<h2 class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">
							Upcoming
						</h2>
						<button
							type="button"
							class="text-[11px] font-medium text-stone-500 underline-offset-2 transition hover:underline dark:text-stone-400"
							onclick={() => (filter = 'upcoming')}
						>
							View all
						</button>
					</div>
					{#each upcomingGroups as group (group.date)}
						{@render upcomingGroup(group)}
					{/each}
				{/if}
				{@render taskSection('Completed today', todayGroups.completedToday, 'neutral')}
			{:else if filter === 'upcoming'}
				{#each upcomingGroups as group (group.date)}
					{@render upcomingGroup(group)}
				{/each}
			{:else if filter === 'no-date'}
				<ul class="space-y-2">
					{#each noDateTasks as item (item.key)}
						<TaskRow
							task={item}
							{today}
							busy={busyKey === item.key}
							ontoggle={toggleTask}
							ondue={setDue}
							oncompleted={setCompleted}
							onreschedule={reschedule}
						/>
					{/each}
				</ul>
			{:else}
				<ul class="space-y-2">
					{#each completedTasks as item (item.key)}
						<TaskRow
							task={item}
							{today}
							busy={busyKey === item.key}
							ontoggle={toggleTask}
							ondue={setDue}
							oncompleted={setCompleted}
							onreschedule={reschedule}
						/>
					{/each}
				</ul>
			{/if}
		</div>
	</div>
</div>

{#if showAddTask}
	<AddTaskDialog onclose={() => (showAddTask = false)} />
{/if}

{#snippet upcomingGroup(group: UpcomingTaskGroup)}
	<section class="mt-7 first:mt-0">
		<div class="flex items-baseline justify-between gap-3">
			<h2 class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">
				{formatJournalDate(group.date)}
			</h2>
			<span class="text-[11px] text-stone-400 dark:text-stone-500">
				{sectionCountLabel(group.tasks.length)}
			</span>
		</div>
		<ul class="mt-3 space-y-2">
			{#each group.tasks as item (item.key)}
				<TaskRow
					task={item}
					{today}
					busy={busyKey === item.key}
					ontoggle={toggleTask}
					ondue={setDue}
					oncompleted={setCompleted}
					onreschedule={reschedule}
				/>
			{/each}
		</ul>
	</section>
{/snippet}
