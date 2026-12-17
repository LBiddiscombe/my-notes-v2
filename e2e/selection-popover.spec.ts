import { expect, test, type Page } from '@playwright/test';

async function openJournalEditor(page: Page, markdown: string) {
	await page.goto('/journal');
	const editor = page.locator('.cm-content').first();
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.insertText(markdown);
	await page.waitForTimeout(100);
}

async function readJournalMarkdown(page: Page): Promise<string> {
	return page.evaluate(
		() =>
			new Promise<string>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () => reject(request.error ?? new Error('Could not open database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('notes', 'readonly');
					const getAll = transaction.objectStore('notes').getAll();
					getAll.onsuccess = () => {
						const notes = getAll.result as Array<{ kind: string; markdown: string }>;
						const journal = notes.filter((note) => note.kind === 'journal').at(-1);
						database.close();
						resolve(journal?.markdown ?? '');
					};
					getAll.onerror = () => {
						database.close();
						reject(getAll.error ?? new Error('Could not read notes'));
					};
				};
			})
	);
}

async function selectLastWord(page: Page, word: string) {
	for (let index = 0; index < word.length; index += 1) {
		await page.keyboard.press('Shift+ArrowLeft');
	}
}

test('selection popover formats inline text and lists', async ({ page }) => {
	await openJournalEditor(page, 'Hello world');
	await selectLastWord(page, 'world');

	const toolbar = page.getByRole('toolbar', { name: 'Selection actions' });
	await expect(toolbar).toBeVisible();

	const bold = toolbar.getByRole('button', { name: 'Bold' });
	await bold.click();
	await expect(bold).toHaveAttribute('aria-pressed', 'true');
	await expect(toolbar).toBeVisible();

	const italic = toolbar.getByRole('button', { name: 'Italic' });
	await italic.click();
	await expect(italic).toHaveAttribute('aria-pressed', 'true');

	await page.waitForTimeout(700);
	expect(await readJournalMarkdown(page)).toBe('Hello ***world***');

	await bold.click();
	await page.waitForTimeout(700);
	expect(await readJournalMarkdown(page)).toBe('Hello *world*');
});

test('selection popover converts list types across selected lines', async ({ page }) => {
	await openJournalEditor(page, 'one\ntwo');
	await page.keyboard.press('ControlOrMeta+a');

	const toolbar = page.getByRole('toolbar', { name: 'Selection actions' });
	await expect(toolbar).toBeVisible();

	await toolbar.getByRole('button', { name: 'Bullet list' }).click();
	await page.waitForTimeout(700);
	expect(await readJournalMarkdown(page)).toBe('- one\n- two');

	await toolbar.getByRole('button', { name: 'Numbered list' }).click();
	await page.waitForTimeout(700);
	expect(await readJournalMarkdown(page)).toBe('1. one\n2. two');

	await toolbar.getByRole('button', { name: 'Task list' }).click();
	await page.waitForTimeout(700);
	expect(await readJournalMarkdown(page)).toBe('- [ ] one\n- [ ] two');

	await toolbar.getByRole('button', { name: 'Task list' }).click();
	await page.waitForTimeout(700);
	expect(await readJournalMarkdown(page)).toBe('one\ntwo');
});

test('Mod+B and Mod+I toggle bold and italic for a selection', async ({ page }) => {
	await openJournalEditor(page, 'Hello world');
	await selectLastWord(page, 'world');

	await page.keyboard.press('ControlOrMeta+b');
	await page.waitForTimeout(700);
	expect(await readJournalMarkdown(page)).toBe('Hello **world**');

	await page.keyboard.press('ControlOrMeta+i');
	await page.waitForTimeout(700);
	expect(await readJournalMarkdown(page)).toBe('Hello ***world***');

	await page.keyboard.press('ControlOrMeta+b');
	await page.waitForTimeout(700);
	expect(await readJournalMarkdown(page)).toBe('Hello *world*');
});

test('double-clicking a word shows the popover', async ({ page }) => {
	await openJournalEditor(page, 'Hello world');
	await page.locator('.cm-line').filter({ hasText: 'Hello world' }).dblclick();

	const toolbar = page.getByRole('toolbar', { name: 'Selection actions' });
	await expect(toolbar).toBeVisible();
	await expect(toolbar.getByRole('button', { name: 'Bold' })).toBeVisible();
});

test('selection popover hides on Escape and does not linger on blur', async ({ page }) => {
	await openJournalEditor(page, 'Hello world');
	await selectLastWord(page, 'world');

	const toolbar = page.getByRole('toolbar', { name: 'Selection actions' });
	await expect(toolbar).toBeVisible();

	await page.keyboard.press('Escape');
	await expect(toolbar).toHaveCount(0);
	await page.keyboard.up('Shift');

	await page.locator('.cm-content').click();
	await page.keyboard.press('End');
	await selectLastWord(page, 'world');
	await expect(toolbar).toBeVisible();

	await page.locator('h2').first().click();
	await expect(toolbar).toHaveCount(0);
});

test('selection popover offers only copy inside fenced code and copies rich HTML', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const markdown = [
		'# Heading',
		'',
		'Hello **bold** and [Other](/notes/other) and [Web](https://example.com).',
		'',
		'- [x] done',
		'- [ ] open',
		'',
		'```js',
		'const a = 1;',
		'```'
	].join('\n');
	await openJournalEditor(page, markdown);
	await page.keyboard.press('ControlOrMeta+End');

	const toolbar = page.getByRole('toolbar', { name: 'Selection actions' });

	// Select a word inside the fenced code block: only copy remains.
	for (let index = 0; index < 5; index += 1) await page.keyboard.press('Shift+ArrowLeft');
	await expect(toolbar).toBeVisible();
	await expect(toolbar.getByRole('button', { name: 'Copy as rich text' })).toBeVisible();
	await expect(toolbar.getByRole('button', { name: 'Bold' })).toHaveCount(0);
	await expect(toolbar.getByRole('button', { name: 'Bullet list' })).toHaveCount(0);

	// Escape then expand from the code block to the whole note for the copy.
	await page.keyboard.press('Escape');
	await page.keyboard.press('ControlOrMeta+a');
	await page.keyboard.press('ControlOrMeta+a');
	await page.keyboard.press('ControlOrMeta+a');
	await expect(toolbar).toBeVisible();
	await toolbar.getByRole('button', { name: 'Copy as rich text' }).click();
	await expect(page.getByText('Copied')).toBeVisible();

	const clipboard = await page.evaluate(async () => {
		const [item] = await navigator.clipboard.read();
		return {
			html: await (await item.getType('text/html')).text(),
			text: await (await item.getType('text/plain')).text()
		};
	});

	expect(clipboard.html).toContain('<h1>Heading</h1>');
	expect(clipboard.html).toContain('<strong>bold</strong>');
	expect(clipboard.html).toContain('Other and <a href="https://example.com/">Web</a>');
	expect(clipboard.html).toContain('☑ done');
	expect(clipboard.html).toContain('☐ open');
	expect(clipboard.html).not.toContain('class=');
	expect(clipboard.text).toContain('Heading');
	expect(clipboard.text).toContain('Hello bold and Other and Web.');
	expect(clipboard.text).toContain('☑ done');
	expect(clipboard.text).not.toContain('**');

	await expect(toolbar).toHaveCount(0, { timeout: 3000 });
});

test('copying a Mermaid block embeds the rendered diagram as an image', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const markdown = 'Before\n\n```mermaid\ngraph TD;\n  A-->B;\n```';
	await openJournalEditor(page, markdown);
	await page.keyboard.press('ControlOrMeta+a');
	await page.keyboard.press('ControlOrMeta+a');
	await page.keyboard.press('ControlOrMeta+a');

	const toolbar = page.getByRole('toolbar', { name: 'Selection actions' });
	await expect(toolbar).toBeVisible();
	await toolbar.getByRole('button', { name: 'Copy as rich text' }).click();
	await expect(page.getByText('Copied')).toBeVisible({ timeout: 10000 });

	const html = await page.evaluate(async () => {
		const [item] = await navigator.clipboard.read();
		return (await item.getType('text/html')).text();
	});
	expect(html).toContain('<img src="data:image/svg+xml;base64,');
	expect(html).toContain('alt="Mermaid diagram"');
	expect(html).not.toContain('graph TD');
});

test('copying an image attachment embeds it as a data URL', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const png = Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lp3JXwAAAABJRU5ErkJggg==',
		'base64'
	);
	await openJournalEditor(page, 'Picture: ');
	await page.locator('.cm-content').first().click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.locator('input[type="file"]').setInputFiles({
		name: 'pixel.png',
		mimeType: 'image/png',
		buffer: png
	});
	await page.waitForTimeout(600);
	await page.keyboard.press('ControlOrMeta+a');

	const toolbar = page.getByRole('toolbar', { name: 'Selection actions' });
	await expect(toolbar).toBeVisible();
	await toolbar.getByRole('button', { name: 'Copy as rich text' }).click();
	await expect(page.getByText('Copied')).toBeVisible({ timeout: 10000 });

	const html = await page.evaluate(async () => {
		const [item] = await navigator.clipboard.read();
		return (await item.getType('text/html')).text();
	});
	expect(html).toContain('<img src="data:image/png;base64,');
	expect(html).toContain('Picture:');
});

test('copying a partial selection expands to the whole touched block', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const markdown = 'First paragraph words.\n\nSecond paragraph with **bold** words.';
	await openJournalEditor(page, markdown);
	await selectLastWord(page, 'words.');

	const toolbar = page.getByRole('toolbar', { name: 'Selection actions' });
	await expect(toolbar).toBeVisible();
	await toolbar.getByRole('button', { name: 'Copy as rich text' }).click();
	await expect(page.getByText('Copied')).toBeVisible();

	const text = await page.evaluate(() => navigator.clipboard.readText());
	expect(text).toBe('Second paragraph with bold words.');
});
