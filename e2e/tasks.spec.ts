import { expect, test } from '@playwright/test';

function todayISO() {
	const date = new Date();
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function shiftDate(iso: string, days: number) {
	const [year, month, day] = iso.split('-').map(Number);
	const date = new Date(year, month - 1, day);
	date.setDate(date.getDate() + days);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function addJournalTasks(
	page: import('@playwright/test').Page,
	date: string,
	markdown: string
) {
	await page.goto(`/journal/${date}`);
	const editor = page.locator('.cm-content');
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.insertText(markdown);
	await page.waitForTimeout(900);
}

async function seedTasks(page: import('@playwright/test').Page) {
	const today = todayISO();
	const yesterday = shiftDate(today, -1);
	const tomorrow = shiftDate(today, 1);
	const dayAfter = shiftDate(today, 2);
	const twoDaysAgo = shiftDate(today, -2);

	await addJournalTasks(
		page,
		yesterday,
		[
			'- [ ] Carried over item',
			`- [ ] Overdue item @due(${twoDaysAgo})`,
			`- [ ] Past planned with future due @due(${dayAfter})`
		].join('\n')
	);
	await addJournalTasks(
		page,
		today,
		['- [ ] Planned today item', `- [ ] Due today item @due(${today})`].join('\n')
	);
	await addJournalTasks(
		page,
		tomorrow,
		['- [ ] Upcoming planned item', `- [ ] Upcoming due item @due(${dayAfter})`].join('\n')
	);

	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.locator('#note-title').fill('Task page');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page).toHaveURL(/\/notes\/task-page/);

	await page.locator('.cm-content').click();
	await page.keyboard.insertText(
		['- [ ] Undated page task', `- [x] Done recently @completed(${today})`, '', '#work'].join('\n')
	);
	await page.keyboard.press('Escape');
	await page.waitForTimeout(900);

	return { today, yesterday, tomorrow, dayAfter, twoDaysAgo };
}

async function readJournalMarkdown(page: import('@playwright/test').Page, date: string) {
	return page.evaluate(async (journalDate) => {
		return new Promise<string | undefined>((resolve, reject) => {
			const request = indexedDB.open('my-notes-v2');
			request.onerror = () =>
				reject(new Error(request.error?.message ?? 'Could not open the database'));
			request.onsuccess = () => {
				const db = request.result;
				const transaction = db.transaction('notes', 'readonly');
				const store = transaction.objectStore('notes');
				const all = store.getAll();
				all.onerror = () => reject(new Error(all.error?.message ?? 'Could not read notes'));
				all.onsuccess = () => {
					const note = (all.result as Array<{ journalDate?: string; markdown: string }>).find(
						(candidate) => candidate.journalDate === journalDate
					);
					resolve(note?.markdown);
				};
			};
		});
	}, date);
}

async function readNoteMarkdown(page: import('@playwright/test').Page, slug: string) {
	return page.evaluate(async (noteSlug) => {
		return new Promise<string | undefined>((resolve, reject) => {
			const request = indexedDB.open('my-notes-v2');
			request.onerror = () =>
				reject(new Error(request.error?.message ?? 'Could not open the database'));
			request.onsuccess = () => {
				const db = request.result;
				const transaction = db.transaction('notes', 'readonly');
				const store = transaction.objectStore('notes');
				const all = store.getAll();
				all.onerror = () => reject(new Error(all.error?.message ?? 'Could not read notes'));
				all.onsuccess = () => {
					const note = (all.result as Array<{ slug?: string; markdown: string }>).find(
						(candidate) => candidate.slug === noteSlug
					);
					resolve(note?.markdown);
				};
			};
		});
	}, slug);
}

test('Ctrl/Cmd+Enter cycles list → unchecked → checked → list', async ({ page }) => {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.getByLabel('Title').fill('Task Cycle Test');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page).toHaveURL(/\/notes\/task-cycle-test/);

	const editor = page.locator('.cm-content');
	await editor.click();
	await page.keyboard.type('- a task');

	await page.keyboard.press('ControlOrMeta+Enter');
	await page.waitForTimeout(900);
	expect(await readNoteMarkdown(page, 'task-cycle-test')).toContain('- [ ] a task');

	await page.keyboard.press('ControlOrMeta+Enter');
	await page.waitForTimeout(900);
	expect(await readNoteMarkdown(page, 'task-cycle-test')).toMatch(
		/- \[x\] a task @completed\(\d{4}-\d{2}-\d{2}\)/
	);

	await page.keyboard.press('ControlOrMeta+Enter');
	await page.waitForTimeout(900);
	const markdown = await readNoteMarkdown(page, 'task-cycle-test');
	expect(markdown).toContain('- a task');
	expect(markdown).not.toContain('@completed');
});

test('the Tasks view groups Today, Upcoming, No date and Completed', async ({ page }) => {
	await seedTasks(page);
	await page.goto('/tasks');
	const main = page.locator('main');

	await expect(main.getByText('Overdue item')).toBeVisible();
	await expect(main.getByText('Due today item')).toBeVisible();
	await expect(main.getByText('Planned today item')).toBeVisible();
	await expect(main.getByText('Carried over item')).toBeVisible();
	await expect(main.getByText('Upcoming planned item')).toBeVisible();

	await expect(main.getByRole('heading', { name: 'Overdue' })).toBeVisible();
	await expect(main.getByRole('heading', { name: 'Due today' })).toBeVisible();
	await expect(main.getByRole('heading', { name: 'Planned today' })).toBeVisible();
	await expect(main.getByRole('heading', { name: 'Carried over' })).toBeVisible();
	await expect(main.getByRole('heading', { name: 'Upcoming' })).toBeVisible();

	await main.getByRole('button', { name: /^Upcoming/ }).click();
	await expect(main.getByText('Upcoming planned item')).toBeVisible();
	await expect(main.getByText('Upcoming due item')).toBeVisible();
	await expect(main.getByText('Past planned with future due')).toBeVisible();

	await main.getByRole('button', { name: /^No date/ }).click();
	await expect(main.getByText('Undated page task')).toBeVisible();
	await expect(main.getByText('Carried over item')).toHaveCount(0);

	await main.getByRole('button', { name: /^Completed/ }).click();
	await expect(main.getByText('Done recently')).toBeVisible();
});

test('the Tag filter narrows tasks by the containing Note', async ({ page }) => {
	await seedTasks(page);
	await page.goto('/tasks');
	const main = page.locator('main');

	await main.getByRole('button', { name: '#work' }).click();
	await expect(main.getByText('Nothing is due, planned, or coming up.')).toBeVisible();

	await main.getByRole('button', { name: /^No date/ }).click();
	await expect(main.getByText('Undated page task')).toBeVisible();
});

test('toggling a task from the view writes the Markdown', async ({ page }) => {
	const { today } = await seedTasks(page);
	await page.goto('/tasks');
	const main = page.locator('main');

	await main.getByRole('checkbox', { name: /Due today item/ }).check();
	await page.waitForTimeout(700);

	await expect(
		main.locator('li[data-cooling="true"]').filter({ hasText: 'Due today item' })
	).toBeVisible();
	await main.getByRole('button', { name: /^Completed/ }).click();
	await expect(main.getByText('Due today item')).toBeVisible();

	const markdown = await readJournalMarkdown(page, today);
	expect(markdown).toMatch(/- \[x\] Due today item .*@completed\(/);
});

test('a checked task strikes through in place during the cool-off, with live counts', async ({
	page
}) => {
	const { today } = await seedTasks(page);
	await page.goto('/tasks');
	const main = page.locator('main');
	const row = () => main.locator('li').filter({ hasText: 'Due today item' });
	const title = () => row().getByText('Due today item', { exact: true });

	await expect(main.getByRole('checkbox', { name: /Due today item/ })).toBeVisible();
	const summary = main.getByText(/\d+ open tasks? · \d+ completed/);
	const beforeMatch = (await summary.textContent())!.match(/(\d+) open tasks · (\d+) completed/)!;
	const open = Number(beforeMatch[1]);
	const completed = Number(beforeMatch[2]);
	await main.getByRole('checkbox', { name: /Due today item/ }).check();

	await expect
		.poll(async () => (await readJournalMarkdown(page, today)) ?? '')
		.toContain('- [x] Due today item');
	await expect(summary).toHaveText(`${open - 1} open tasks · ${completed + 1} completed`);
	await expect(row()).toHaveAttribute('data-cooling', 'true');
	await expect(row().getByRole('checkbox')).toBeChecked();
	await expect(title()).toHaveClass(/line-through/);

	// Unticking during the cool-off cancels it and restores the live row unstruck.
	await row().getByRole('checkbox').uncheck();
	await expect(row()).not.toHaveAttribute('data-cooling', /.*/);
	await expect(row().getByRole('checkbox')).not.toBeChecked();
	await expect(title()).not.toHaveClass(/line-through/);
	await expect(summary).toHaveText(`${open} open tasks · ${completed} completed`);

	// Checking again runs a fresh cool-off, after which the row disappears.
	await row().getByRole('checkbox').check();
	await expect(row()).toHaveAttribute('data-cooling', 'true');
	await expect(row()).toHaveCount(1, { timeout: 2000 });
	await expect(row()).toHaveCount(0, { timeout: 7000 });
});

test('unticking in Completed lingers unstruck, and re-checking cancels the cool-off', async ({
	page
}) => {
	await seedTasks(page);
	await page.goto('/tasks');
	const main = page.locator('main');
	await main.getByRole('button', { name: /^Completed/ }).click();

	const row = () => main.locator('li').filter({ hasText: 'Done recently' });
	const title = () => row().getByText('Done recently', { exact: true });
	await expect(title()).toHaveClass(/line-through/);

	await row().getByRole('checkbox').uncheck();
	await expect(row()).toHaveAttribute('data-cooling', 'true');
	await expect(row().getByRole('checkbox')).not.toBeChecked();
	await expect(title()).not.toHaveClass(/line-through/);

	// Re-checking during the cool-off cancels it and restores the live Completed row.
	await row().getByRole('checkbox').check();
	await expect(row()).not.toHaveAttribute('data-cooling', /.*/);
	await expect(row().getByRole('checkbox')).toBeChecked();
	await expect(title()).toHaveClass(/line-through/);

	// Unticking again then switching tabs clears the cooling row immediately.
	await row().getByRole('checkbox').uncheck();
	await expect(row()).toHaveAttribute('data-cooling', 'true');
	await main.getByRole('button', { name: /^Today/ }).click();
	await main.getByRole('button', { name: /^Completed/ }).click();
	await expect(row()).toHaveCount(0);
});

test('Show completed reveals tasks completed today', async ({ page }) => {
	await seedTasks(page);
	await page.goto('/tasks');
	const main = page.locator('main');

	await main.getByRole('checkbox', { name: /Carried over item/ }).check();
	await main.getByRole('checkbox', { name: /Due today item/ }).check();
	await page.waitForTimeout(700);
	await expect(
		main.locator('li[data-cooling="true"]').filter({ hasText: 'Carried over item' })
	).toBeVisible();
	await expect(
		main.locator('li[data-cooling="true"]').filter({ hasText: 'Due today item' })
	).toBeVisible();

	await main.getByRole('button', { name: 'Show completed' }).click();

	await expect(main.getByRole('heading', { name: 'Completed today' })).toBeVisible();
	await expect(main.getByText('Carried over item')).toBeVisible();
	await expect(main.getByText('Due today item')).toBeVisible();

	const carriedRow = main.locator('li').filter({ hasText: 'Carried over item' });
	await expect(carriedRow.getByText('Completed today')).toBeVisible();
});

test('reschedules a carried-over task onto another Journal day', async ({ page }) => {
	const { yesterday, tomorrow } = await seedTasks(page);
	await page.goto('/tasks');
	const main = page.locator('main');

	const row = main.locator('li').filter({ hasText: 'Carried over item' });
	await row.getByRole('button', { name: 'Reschedule' }).click();
	await row.getByLabel('Move to Journal day').fill(tomorrow);
	await row.getByRole('button', { name: 'Move task' }).click();
	await page.waitForTimeout(700);

	await expect(main.getByText('Carried over · planned')).toHaveCount(0);
	await main.getByRole('button', { name: /^Upcoming/ }).click();
	await expect(main.getByText('Carried over item')).toBeVisible();

	expect(await readJournalMarkdown(page, yesterday)).not.toContain('Carried over item');
	expect(await readJournalMarkdown(page, tomorrow)).toContain('- [ ] Carried over item');
});

test('adds a task to a future Journal day', async ({ page }) => {
	const { dayAfter } = await seedTasks(page);
	await page.goto('/tasks');
	const main = page.locator('main');

	await main.getByRole('button', { name: 'Add task' }).click();
	const dialog = page.getByRole('dialog', { name: 'Add Task' });
	await dialog.getByLabel('Task').fill('Plan the launch');
	await dialog.getByLabel('Journal day').fill(dayAfter);
	await dialog.getByRole('button', { name: 'Add task' }).click();
	await page.waitForTimeout(700);

	await main.getByRole('button', { name: /^Upcoming/ }).click();
	await expect(main.getByText('Plan the launch')).toBeVisible();

	expect(await readJournalMarkdown(page, dayAfter)).toContain('- [ ] Plan the launch');
});

test('task date pickers update the Due and Completed Dates', async ({ page }) => {
	const { tomorrow, yesterday } = await seedTasks(page);
	await page.goto('/tasks');
	const main = page.locator('main');

	const dueRow = main.locator('li').filter({ hasText: 'Planned today item' });
	await dueRow.getByRole('button', { name: /Edit dates for.*Planned today item/ }).click();
	await dueRow.getByLabel('Due date').fill(tomorrow);
	await page.waitForTimeout(700);

	await main.getByRole('button', { name: /^Upcoming/ }).click();
	await expect(main.getByText('Planned today item')).toBeVisible();

	await main.getByRole('button', { name: /^Completed/ }).click();
	const completedRow = main.locator('li').filter({ hasText: 'Done recently' });
	await completedRow.getByRole('button', { name: /Edit dates for.*Done recently/ }).click();
	await completedRow.getByLabel('Completed date').fill(yesterday);
	await page.waitForTimeout(700);

	const markdown = await readNoteMarkdown(page, 'task-page');
	expect(markdown).toContain(`- [x] Done recently @completed(${yesterday})`);
});

test('@ on a task line adds a Due Date, including a custom date', async ({ page }) => {
	const today = todayISO();

	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.locator('#note-title').fill('Due Shortcut');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page).toHaveURL(/\/notes\/due-shortcut/);

	await page.locator('.cm-content').click();
	await page.keyboard.type('- [ ] Call the plumber @');
	await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('Tomorrow');
	await page.keyboard.press('Enter');
	await page.waitForTimeout(900);

	expect(await readNoteMarkdown(page, 'due-shortcut')).toContain(
		`- [ ] Call the plumber @due(${today})`
	);

	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.insertText('\n- [ ] Book the room ');
	await page.keyboard.type('@');
	await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('Choose date…');
	await page.getByText('Choose date…', { exact: true }).click();

	const dialog = page.getByRole('dialog', { name: 'Due date' });
	await dialog.locator('input[type="date"]').fill('2026-12-20');
	await dialog.getByRole('button', { name: 'Set due date' }).click();
	await page.waitForTimeout(900);

	const markdown = await readNoteMarkdown(page, 'due-shortcut');
	expect(markdown).toContain('- [ ] Book the room @due(2026-12-20)');
	// The custom picker must consume the trigger `@` rather than leaving it behind.
	expect(markdown?.trimEnd()).toMatch(/@due\(2026-12-20\)$/);
});

test('long unbroken task text wraps inside its task row', async ({ page }) => {
	const longUrl = `https://example.com/${'a'.repeat(220)}`;
	await addJournalTasks(page, todayISO(), `- [ ] ${longUrl}`);
	await page.goto('/tasks');

	const row = page.locator('main li').filter({ hasText: 'https://example.com' });
	await expect(row).toBeVisible();
	const metrics = await row.evaluate((element) => {
		const link = [...element.querySelectorAll('a')].find((candidate) =>
			candidate.textContent?.includes('https://example.com')
		);
		if (!link) return null;
		const rowRect = element.getBoundingClientRect();
		const linkRect = link.getBoundingClientRect();
		return {
			overflow: element.scrollWidth > element.clientWidth,
			withinRow: linkRect.right <= rowRect.right,
			wrapped: linkRect.height > 28
		};
	});

	expect(metrics).not.toBeNull();
	expect(metrics!.overflow).toBe(false);
	expect(metrics!.withinRow).toBe(true);
	expect(metrics!.wrapped).toBe(true);
});

test('@ outside a task line no longer opens the Internal Link picker', async ({ page }) => {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.locator('#note-title').fill('At Alias Retired');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page).toHaveURL(/\/notes\/at-alias-retired/);

	await page.locator('.cm-content').click();
	await page.keyboard.type('Reach me @anyone');
	await page.waitForTimeout(600);

	await expect(page.locator('.cm-tooltip-autocomplete')).toHaveCount(0);
});
