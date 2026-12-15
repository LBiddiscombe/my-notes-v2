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

async function setup(page: import('@playwright/test').Page, markdown: string) {
	await page.goto('/journal');
	const editor = page.locator('.cm-content').first();
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.insertText(markdown);
	await page.waitForTimeout(650);
}

async function savedMarkdown(page: import('@playwright/test').Page) {
	return page.evaluate(
		() =>
			new Promise<string>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () =>
					reject(request.error ?? new Error('Could not open the notes database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('notes', 'readonly');
					const get = transaction.objectStore('notes').getAll();
					get.onsuccess = () => {
						const notes = get.result as Array<{ kind: string; markdown?: string }>;
						database.close();
						resolve(notes.find((note) => note.kind === 'journal')?.markdown ?? '');
					};
					get.onerror = () => {
						database.close();
						reject(get.error ?? new Error('Could not read notes'));
					};
				};
			})
	);
}

async function seedJournalNote(
	page: import('@playwright/test').Page,
	journalDate: string,
	markdown: string
) {
	await page.evaluate(
		({ journalDate, markdown }) =>
			new Promise<void>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () =>
					reject(request.error ?? new Error('Could not open the notes database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('notes', 'readwrite');
					transaction.objectStore('notes').add({
						kind: 'journal',
						journalDate,
						markdown,
						createdAt: new Date(),
						updatedAt: new Date()
					});
					transaction.oncomplete = () => {
						database.close();
						resolve();
					};
					transaction.onerror = () => {
						database.close();
						reject(transaction.error ?? new Error('Could not seed a journal note'));
					};
				};
			}),
		{ journalDate, markdown }
	);
}

const nested = [
	'1. one',
	'2. two',
	'3. three',
	'4. four',
	'   1. one',
	'   2. two',
	'      1. deep',
	'5. five'
].join('\n');

test('ordered lists normalize markers and show hierarchical labels', async ({ page }) => {
	await setup(
		page,
		'1. one\n2. two\n3. three\n4. four\n   7. four one\n   9. four two\n      5. deep\n6. six'
	);

	expect(await savedMarkdown(page)).toBe(
		'1. one\n2. two\n3. three\n4. four\n   1. four one\n   2. four two\n      1. deep\n5. six'
	);
	expect(await page.locator('.cm-ordered').allTextContents()).toEqual([
		'1.',
		'2.',
		'3.',
		'4.',
		'4.1.',
		'4.2.',
		'4.2.1.',
		'5.'
	]);

	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+a');
	await page.keyboard.insertText('1. one\n2. two\n\nparagraph\n\n5. five\n9. six');
	await page.waitForTimeout(650);
	expect(await savedMarkdown(page)).toBe('1. one\n2. two\n\nparagraph\n\n1. five\n2. six');
});

test('enter and delete renumber ordered list items', async ({ page }) => {
	await setup(page, '1. one\n2. two\n3. three');

	await page.locator('.cm-line').filter({ hasText: '2. two' }).click();
	await page.keyboard.press('End');
	await page.keyboard.press('Enter');
	await page.keyboard.type('new');
	await page.waitForTimeout(650);
	expect(await savedMarkdown(page)).toBe('1. one\n2. two\n3. new\n4. three');

	await page.locator('.cm-line').filter({ hasText: '3. new' }).click();
	await page.keyboard.press('ControlOrMeta+Shift+k');
	await page.waitForTimeout(650);
	expect(await savedMarkdown(page)).toBe('1. one\n2. two\n3. three');
});

test('alt-arrow moves list subtrees among siblings and renumbers', async ({ page }) => {
	await setup(page, nested);

	// First child cannot leave its own level.
	await page.locator('.cm-line').filter({ hasText: '4.1. one' }).click();
	await page.keyboard.press('Alt+ArrowUp');
	await page.waitForTimeout(650);
	expect(await savedMarkdown(page)).toBe(nested);

	// Second child moves above the first, carrying its nested subtree.
	await page.locator('.cm-line').filter({ hasText: '4.2. two' }).click();
	await page.keyboard.press('Alt+ArrowUp');
	await page.waitForTimeout(650);
	const childSwapped = [
		'1. one',
		'2. two',
		'3. three',
		'4. four',
		'   1. two',
		'      1. deep',
		'   2. one',
		'5. five'
	].join('\n');
	expect(await savedMarkdown(page)).toBe(childSwapped);

	// Cursor followed the moved item.
	await page.keyboard.type('!');
	await page.waitForTimeout(650);
	expect(await savedMarkdown(page)).toBe(childSwapped.replace('1. two', '1. two!'));
	await page.keyboard.press('ControlOrMeta+z');
	await page.waitForTimeout(650);
	expect(await savedMarkdown(page)).toBe(childSwapped);
	await page.keyboard.press('ControlOrMeta+z');
	await page.waitForTimeout(650);
	expect(await savedMarkdown(page)).toBe(nested);

	// Moving a parent carries its whole subtree and renumbers the siblings.
	await page.locator('.cm-line').filter({ hasText: '4. four' }).click();
	await page.keyboard.press('Alt+ArrowUp');
	await page.waitForTimeout(650);
	expect(await savedMarkdown(page)).toBe(
		[
			'1. one',
			'2. two',
			'3. four',
			'   1. one',
			'   2. two',
			'      1. deep',
			'4. three',
			'5. five'
		].join('\n')
	);
});

test('Tab nests an ordered list item one level and Shift-Tab dedents it', async ({ page }) => {
	await setup(page, '1. one\n2. two\n3. three');
	await page.locator('.cm-line').filter({ hasText: '2. two' }).click();
	await page.keyboard.press('Tab');
	await page.waitForTimeout(650);
	expect(await savedMarkdown(page)).toBe('1. one\n   1. two\n2. three');

	await page.keyboard.press('Shift+Tab');
	await page.waitForTimeout(650);
	expect(await savedMarkdown(page)).toBe('1. one\n2. two\n3. three');
});

test('ordered list text indents one 26px step per nesting level', async ({ page }) => {
	await page.setViewportSize({ width: 900, height: 900 });
	await setup(page, '1. one\n   1. two\n      1. three\n         1. four');
	const xs: number[] = [];
	for (let index = 0; index < 4; index += 1) {
		xs.push(
			await page
				.locator('.cm-line')
				.nth(index)
				.evaluate((element) => {
					const spans = [...element.querySelectorAll('span.font-body')];
					const last = spans[spans.length - 1]?.getBoundingClientRect();
					return last ? Math.round(last.x) : 0;
				})
		);
	}

	for (let index = 1; index < xs.length; index += 1) {
		expect(Math.abs(xs[index] - xs[index - 1] - 26)).toBeLessThanOrEqual(1);
	}
});

test('read-only render uses hierarchical ordered-list counters', async ({ page }) => {
	const yesterday = shiftDate(todayISO(), -1);
	await page.goto('/journal');
	await expect(page.locator('.journal-day').first()).toBeVisible();
	await seedJournalNote(page, yesterday, nested);
	await page.goto('/journal');

	const day = page.locator(`#journal-day-${yesterday}`);
	await expect(day).toContainText('four');
	const styles = await day.evaluate((element) => {
		const ol = element.querySelector('ol');
		const li = ol?.querySelector(':scope > li');
		if (!ol || !li) return null;
		const before = getComputedStyle(li, '::before');
		return {
			listStyle: getComputedStyle(ol).listStyleType,
			content: before.content,
			position: before.position,
			right: before.right
		};
	});
	expect(styles).not.toBeNull();
	expect(styles!.listStyle).toBe('none');
	expect(styles!.content).toContain('counters(ordered-list-item');
	expect(styles!.position).toBe('absolute');
	expect(styles!.right).not.toBe('auto');
});
