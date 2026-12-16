<script lang="ts">
	import { resolve } from '$app/paths';
	import { CalendarDays, CheckSquare, Plus } from '@lucide/svelte';
	import AddTaskDialog from '#lib/components/AddTaskDialog.svelte';
	import TaskRow from '#lib/components/TaskRow.svelte';
	import { saveNoteMarkdown } from '#lib/db/notes';
	import { rescheduleTask } from '#lib/db/tasks';
	import { library } from '#lib/stores/library.svelte';
	import { showNotice } from '#lib/stores/notice.svelte';
	import {
		setTaskCompletedDate,
		setTaskDueDate,
		toggleTask as toggleTaskEdit
	} from '#lib/noteSyntax';
	import { formatJournalDate, todayISO } from '#lib/utils/date';
	import {
		filterTasksByTags,
		getCompletedTasks,
		getNoDateTasks,
		getTaskTags,
		groupTasksForToday,
		groupUpcomingTasks,
		mergeCoolingTasks,
		TASK_COOL_OFF_MS,
		type CompletedRange,
		type CoolingPlacement,
		type Task,
		type TaskEntry
	} from '#lib/utils/tasks';

	type TaskFilter = 'today' | 'upcoming' | 'no-date' | 'completed';

	interface CoolingEntry extends CoolingPlacement {
		timer: ReturnType<typeof setTimeout>;
	}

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
	let cooling = $state<CoolingEntry[]>([]);
	let coolingSeq = 0;

	const allTasks = $derived(library.tasks);
	const tasksByKey = $derived(new Map(allTasks.map((task) => [task.key, task])));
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
	const upcomingTasksByDate = $derived(
		new Map(upcomingGroups.map((group) => [group.date, group.tasks]))
	);
	const upcomingDates = $derived.by(() => {
		const dates = upcomingGroups.map((group) => group.date);
		for (const entry of cooling) {
			if (!tasksByKey.has(entry.key)) continue;
			if (!entry.section.startsWith('upcoming:')) continue;
			const date = entry.section.slice('upcoming:'.length);
			if (!dates.includes(date)) dates.push(date);
		}
		return dates.sort((a, b) => a.localeCompare(b));
	});
	const hasVisibleCooling = $derived(cooling.some((entry) => tasksByKey.has(entry.key)));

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
		hasVisibleCooling
			? false
			: filter === 'today'
				? todayVisibleCount === 0
				: filter === 'upcoming'
					? upcomingCount === 0
					: filter === 'no-date'
						? noDateTasks.length === 0
						: completedTasks.length === 0
	);

	function selectFilter(next: TaskFilter) {
		clearCooling();
		filter = next;
	}

	function toggleShowCompleted() {
		clearCooling();
		showCompleted = !showCompleted;
	}

	function selectCompletedRange(range: CompletedRange) {
		clearCooling();
		completedRange = range;
	}

	function toggleTag(tag: string) {
		clearCooling();
		activeTags = activeTags.includes(tag)
			? activeTags.filter((item) => item !== tag)
			: [...activeTags, tag];
	}

	function clearTags() {
		clearCooling();
		activeTags = [];
	}

	function removeCooling(key: string) {
		const entry = cooling.find((candidate) => candidate.key === key);
		if (!entry) return;
		clearTimeout(entry.timer);
		cooling = cooling.filter((candidate) => candidate.key !== key);
	}

	function clearCooling() {
		for (const entry of cooling) clearTimeout(entry.timer);
		cooling = [];
	}

	function startCooling(key: string, section: string, after: string | null) {
		const seq = ++coolingSeq;
		const timer = setTimeout(() => removeCooling(key), TASK_COOL_OFF_MS);
		cooling = [...cooling, { key, section, after, seq, timer }];
	}

	$effect(() => {
		const stale = cooling.filter((entry) => !tasksByKey.has(entry.key));
		if (stale.length === 0) return;
		for (const entry of stale) clearTimeout(entry.timer);
		cooling = cooling.filter((entry) => tasksByKey.has(entry.key));
	});

	$effect(() => {
		return () => {
			for (const entry of cooling) clearTimeout(entry.timer);
		};
	});

	function entriesFor(section: string, tasks: Task[]): TaskEntry[] {
		return mergeCoolingTasks(tasks, section, cooling, tasksByKey);
	}

	function toggleAt(entries: TaskEntry[], index: number, section: string, task: Task) {
		const after = index > 0 ? entries[index - 1].task.key : null;
		return toggleTask(task, section, after);
	}

	async function updateTask(task: Task, change: (markdown: string) => string): Promise<boolean> {
		if (task.note.id === undefined || busyKey !== null) return false;

		busyKey = task.key;
		try {
			await saveNoteMarkdown(task.note.id, change(task.note.markdown));
			return true;
		} catch (cause) {
			showNotice(cause instanceof Error ? cause.message : String(cause));
			return false;
		} finally {
			busyKey = null;
		}
	}

	async function toggleTask(task: Task, section: string, after: string | null) {
		const change = (markdown: string) => toggleTaskEdit(markdown, task.taskIndex).markdown;
		if (cooling.some((entry) => entry.key === task.key)) {
			if (await updateTask(task, change)) removeCooling(task.key);
			return;
		}

		if (await updateTask(task, change)) {
			startCooling(task.key, section, after);
		}
	}

	async function setDue(task: Task, date: string | null): Promise<void> {
		await updateTask(task, (markdown) => setTaskDueDate(markdown, task.taskIndex, date).markdown);
	}

	async function setCompleted(task: Task, date: string | null): Promise<void> {
		await updateTask(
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

{#snippet taskSection(section: string, title: string, tasks: Task[], tone: 'danger' | 'neutral')}
	{@const entries = entriesFor(section, tasks)}
	{#if entries.length > 0}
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
				{#each entries as entry, index (entry.task.key)}
					<TaskRow
						task={entry.task}
						{today}
						busy={busyKey === entry.task.key}
						cooling={entry.cooling}
						ontoggle={(task: Task) => toggleAt(entries, index, section, task)}
						ondue={setDue}
						oncompleted={setCompleted}
						onreschedule={reschedule}
					/>
				{/each}
			</ul>
		</section>
	{/if}
{/snippet}

{#snippet flatTaskList(section: string, tasks: Task[])}
	{@const entries = entriesFor(section, tasks)}
	<ul class="space-y-2">
		{#each entries as entry, index (entry.task.key)}
			<TaskRow
				task={entry.task}
				{today}
				busy={busyKey === entry.task.key}
				cooling={entry.cooling}
				ontoggle={(task: Task) => toggleAt(entries, index, section, task)}
				ondue={setDue}
				oncompleted={setCompleted}
				onreschedule={reschedule}
			/>
		{/each}
	</ul>
{/snippet}

<svelte:head>
	<title>Tasks · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-[var(--list-max-width)] px-5 py-8 sm:px-8 sm:py-10">
		<div class="flex flex-wrap items-end justify-between gap-4">
			<div>
				<p class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Planner</p>
				<h1 class="mt-1 font-heading text-3xl font-semibold tracking-tight">Tasks</h1>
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
						onclick={() => selectFilter(tab.id)}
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
						onclick={toggleShowCompleted}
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
					onclick={clearTags}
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
						onclick={() => selectCompletedRange(range.id)}
					>
						{range.label}
					</button>
				{/each}
			</div>
		{/if}

		<div class="mt-6">
			{#if library.loading}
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
					<h2 class="mt-4 font-heading text-xl font-semibold">No tasks yet</h2>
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
				{@render taskSection('overdue', 'Overdue', todayGroups.overdue, 'danger')}
				{@render taskSection('due-today', 'Due today', todayGroups.dueToday, 'neutral')}
				{@render taskSection('planned-today', 'Planned today', todayGroups.plannedToday, 'neutral')}
				{@render taskSection('carried-over', 'Carried over', todayGroups.carriedOver, 'neutral')}
				{#if upcomingDates.length > 0}
					<div
						class="mt-8 flex items-baseline justify-between gap-3 border-t border-stone-200 pt-6 dark:border-stone-800"
					>
						<h2 class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">
							Upcoming
						</h2>
						<button
							type="button"
							class="text-[11px] font-medium text-stone-500 underline-offset-2 transition hover:underline dark:text-stone-400"
							onclick={() => selectFilter('upcoming')}
						>
							View all
						</button>
					</div>
					{#each upcomingDates as date (date)}
						{@render upcomingGroup(date)}
					{/each}
				{/if}
				{@render taskSection(
					'completed-today',
					'Completed today',
					todayGroups.completedToday,
					'neutral'
				)}
			{:else if filter === 'upcoming'}
				{#each upcomingDates as date (date)}
					{@render upcomingGroup(date)}
				{/each}
			{:else if filter === 'no-date'}
				{@render flatTaskList('no-date', noDateTasks)}
			{:else}
				{@render flatTaskList('completed', completedTasks)}
			{/if}
		</div>
	</div>
</div>

{#if showAddTask}
	<AddTaskDialog onclose={() => (showAddTask = false)} />
{/if}

{#snippet upcomingGroup(date: string)}
	{@const tasks = upcomingTasksByDate.get(date) ?? []}
	{@const section = `upcoming:${date}`}
	{@const entries = entriesFor(section, tasks)}
	{#if entries.length > 0}
		<section class="mt-7 first:mt-0">
			<div class="flex items-baseline justify-between gap-3">
				<h2 class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">
					{formatJournalDate(date)}
				</h2>
				<span class="text-[11px] text-stone-400 dark:text-stone-500">
					{sectionCountLabel(tasks.length)}
				</span>
			</div>
			<ul class="mt-3 space-y-2">
				{#each entries as entry, index (entry.task.key)}
					<TaskRow
						task={entry.task}
						{today}
						busy={busyKey === entry.task.key}
						cooling={entry.cooling}
						ontoggle={(task: Task) => toggleAt(entries, index, section, task)}
						ondue={setDue}
						oncompleted={setCompleted}
						onreschedule={reschedule}
					/>
				{/each}
			</ul>
		</section>
	{/if}
{/snippet}
