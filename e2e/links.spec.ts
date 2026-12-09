import { expect, test, type Page } from '@playwright/test';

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

interface StoredNote {
	id: number;
	slug: string;
	markdown: string;
}

async function storedNotes(page: Page): Promise<StoredNote[]> {
	return page.evaluate(
		() =>
			new Promise<StoredNote[]>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onsuccess = () => {
					const transaction = request.result.transaction('notes', 'readonly');
					const all = transaction.objectStore('notes').getAll();
					all.onsuccess = () => resolve(all.result);
					all.onerror = () => reject(new Error(String(all.error)));
				};
				request.onerror = () => reject(new Error(String(request.error)));
			})
	);
}

async function welcomeMarkdown(page: Page): Promise<string> {
	const notes = await storedNotes(page);
	return notes.find((note) => note.slug === 'welcome-to-my-notes')?.markdown ?? '';
}

async function typeAtEnd(page: Page, text: string) {
	await page.goto('/notes/welcome-to-my-notes?focus=1');
	await expect(page.locator('.cm-content')).toBeVisible();
	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type(text);
}

test('the [[ picker links notes and backlinks appear', async ({ page }) => {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.locator('#note-title').fill('Link Target');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page).toHaveURL(/\/notes\/link-target\?focus=1$/);
	await expect(page.locator('.cm-content')).toBeVisible();

	await page.goto('/notes/welcome-to-my-notes?focus=1');
	await expect(page.locator('.cm-content')).toBeVisible();
	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('\n\n[[Link Target');

	await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('Link Target');
	await expect(page.locator('.cm-tooltip-autocomplete')).not.toContainText('Create Page Note');
	await page.keyboard.press('Enter');
	await expect(page.getByText('Saved', { exact: true })).toBeVisible();

	const notes = await storedNotes(page);
	const welcome = notes.find((note) => note.slug === 'welcome-to-my-notes');
	expect(welcome?.markdown).toContain('[Link Target](/notes/link-target)');
	expect(welcome?.markdown).not.toContain('[[Link Target');
	expect(notes.filter((note) => note.slug === 'link-target')).toHaveLength(1);
	expect(notes.some((note) => note.slug === 'link-target-2')).toBe(false);

	await page.goto('/notes/link-target');
	await expect(page.locator('section[aria-label="Backlinks"]')).toContainText(
		'Welcome to My Notes'
	);
});

test('the [[ picker creates a missing Page Note without leaving the editor', async ({ page }) => {
	await typeAtEnd(page, '\n\n[[Kitchen');

	const tooltip = page.locator('.cm-tooltip-autocomplete');
	await expect(tooltip).toContainText('Kitchen Sink');
	await expect(tooltip).toContainText('Create Page Note “Kitchen”');

	// Create is last, so one Up from the selected first match wraps to it.
	await page.keyboard.press('ArrowUp');
	await page.keyboard.press('Enter');

	await expect(page).toHaveURL(/\/notes\/welcome-to-my-notes\?focus=1$/);
	await expect.poll(() => welcomeMarkdown(page)).toContain('[Kitchen](/notes/kitchen)');

	const markdown = await welcomeMarkdown(page);
	expect(markdown).not.toContain('[[Kitchen');

	const notes = await storedNotes(page);
	expect(notes.filter((note) => note.slug === 'kitchen')).toHaveLength(1);
	expect(notes.some((note) => note.slug === 'kitchen-2')).toBe(false);

	await page.goto('/notes/kitchen');
	await expect(page.locator('section[aria-label="Backlinks"]')).toContainText(
		'Welcome to My Notes'
	);
});

test('Create is the default when no Page Note matches', async ({ page }) => {
	await typeAtEnd(page, '\n\n[[Kitchen Plan');

	const tooltip = page.locator('.cm-tooltip-autocomplete');
	await expect(tooltip).toContainText('Create Page Note “Kitchen Plan”');
	await page.keyboard.press('Enter');

	await expect.poll(() => welcomeMarkdown(page)).toContain('[Kitchen Plan](/notes/kitchen-plan)');

	const notes = await storedNotes(page);
	expect(notes.some((note) => note.slug === 'kitchen-plan')).toBe(true);
});

test('editor links edit on a plain click and open with a modifier', async ({ page, context }) => {
	await page.goto('/notes/kitchen-sink');
	await expect(page.locator('.cm-content')).toBeVisible();
	await page.locator('.cm-scroller').evaluate((element) => {
		element.scrollTop = element.scrollHeight;
	});

	const internal = page.locator('.cm-content a[href="/notes/welcome-to-my-notes"]');
	const external = page.locator('.cm-content a[href="https://commonmark.org/"]').last();
	await expect(internal).toBeVisible();
	await expect(external).toBeVisible();
	await expect(internal).not.toHaveAttribute('target', '_blank');
	await expect(external).toHaveAttribute('target', '_blank');
	await expect(external).toHaveAttribute('rel', 'noopener noreferrer');

	const opened: Page[] = [];
	context.on('page', (tab) => opened.push(tab));
	const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';

	await expect(internal).toHaveCSS('cursor', 'text');
	await page.keyboard.down(modifier);
	await expect(internal).toHaveCSS('cursor', 'pointer');
	await page.keyboard.up(modifier);
	await expect(internal).toHaveCSS('cursor', 'text');

	await internal.click();
	await expect(page).toHaveURL(/\/notes\/kitchen-sink$/);
	await expect(page.locator('.cm-content')).toContainText('[Welcome to My Notes]');
	expect(opened).toHaveLength(0);

	await page.goto('/notes/kitchen-sink');
	await expect(page.locator('.cm-content')).toBeVisible();
	await page.locator('.cm-scroller').evaluate((element) => {
		element.scrollTop = element.scrollHeight;
	});
	const internalReloaded = page.locator('.cm-content a[href="/notes/welcome-to-my-notes"]');
	await expect(internalReloaded).toBeVisible();
	await internalReloaded.click({ modifiers: [modifier] });
	await expect(page).toHaveURL(/\/notes\/welcome-to-my-notes$/);
	expect(opened).toHaveLength(0);

	await page.goto('/notes/kitchen-sink');
	await expect(page.locator('.cm-content')).toBeVisible();
	await page.locator('.cm-scroller').evaluate((element) => {
		element.scrollTop = element.scrollHeight;
	});
	const externalReloaded = page.locator('.cm-content a[href="https://commonmark.org/"]').last();
	await expect(externalReloaded).toBeVisible();
	await externalReloaded.click({ modifiers: [modifier] });
	await expect.poll(() => opened.length).toBe(1);
	await expect(opened[0]).toHaveURL(/commonmark\.org/);
	await opened[0].close();
});

test('read-only journal links keep navigation', async ({ page, context }) => {
	const today = todayISO();
	const yesterday = shiftDate(today, -1);
	await page.goto('/journal');
	await page.locator(`#journal-day-${yesterday} header button`).first().click();
	const editor = page.locator(`#journal-day-${yesterday} .cm-content`);
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.insertText(
		'[Internal](/notes/welcome-to-my-notes)\n\n[External](https://commonmark.org/)'
	);
	await page.waitForTimeout(900);

	await page.locator(`#journal-day-${today} header button`).first().click();
	const readOnly = page.locator(`#journal-day-${yesterday} .markdown-body`);
	await expect(readOnly).toBeVisible();

	const opened: Page[] = [];
	context.on('page', (tab) => opened.push(tab));

	await readOnly.locator('a[href="https://commonmark.org/"]').click();
	await expect.poll(() => opened.length).toBe(1);
	await expect(opened[0]).toHaveURL(/commonmark\.org/);
	await opened[0].close();

	await readOnly.locator('a[href="/notes/welcome-to-my-notes"]').click();
	await expect(page).toHaveURL(/\/notes\/welcome-to-my-notes$/);
});

test('a slug-equivalent Title links the existing Page Note', async ({ page }) => {
	await typeAtEnd(page, '\n\n[[Kitchen Sink!');

	const tooltip = page.locator('.cm-tooltip-autocomplete');
	await expect(tooltip).toContainText('Kitchen Sink');
	await expect(tooltip).not.toContainText('Create Page Note');

	await page.keyboard.press('Enter');
	await expect
		.poll(async () => {
			const markdown = await welcomeMarkdown(page);
			return (markdown.match(/\[Kitchen Sink\]\(\/notes\/kitchen-sink\)/g) ?? []).length;
		})
		.toBe(2);

	const markdown = await welcomeMarkdown(page);
	expect(markdown).not.toContain('[[Kitchen Sink!');

	const notes = await storedNotes(page);
	expect(notes.some((note) => note.slug === 'kitchen-sink-2')).toBe(false);
});
