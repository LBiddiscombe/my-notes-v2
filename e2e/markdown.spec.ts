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

const highlightSample = [
	'Before ==Highlighted text== after.',
	'',
	'==**Bold inside** and _italic_==',
	'',
	'`==not highlighted==`',
	'',
	'==unclosed'
].join('\n');

async function markMetrics(mark: import('@playwright/test').Locator) {
	return mark.evaluate((el) => {
		const style = getComputedStyle(el);
		const rect = el.getBoundingClientRect();
		return {
			width: rect.width,
			background: style.backgroundColor,
			font: style.fontFamily,
			padding: `${style.paddingTop} ${style.paddingRight} ${style.paddingBottom} ${style.paddingLeft}`
		};
	});
}

test('typing a dash does not turn the previous line into a heading', async ({ page }) => {
	await page.goto('/journal');
	const editor = page.locator('.cm-content');
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.insertText('This line is normal text');
	await page.keyboard.press('Enter');
	await page.keyboard.type('-');
	await page.waitForTimeout(180);

	const previousLine = page.locator('.cm-line').filter({ hasText: 'This line is normal text' });
	await expect(previousLine).not.toHaveClass(/cm-heading/);
	expect(
		await previousLine.evaluate((line) => {
			const style = getComputedStyle(line);
			return { fontSize: style.fontSize, fontWeight: style.fontWeight };
		})
	).toEqual({ fontSize: '16px', fontWeight: '400' });

	await page.keyboard.type(' a list item');
	await expect(page.locator('.cm-line').filter({ hasText: 'a list item' })).toBeVisible();
});

test('typing an equals highlight does not turn the previous line into a heading', async ({
	page
}) => {
	await page.goto('/journal');
	const editor = page.locator('.cm-content');
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.insertText('This line is normal text');
	await page.keyboard.press('Enter');
	await page.keyboard.type('=');
	await page.waitForTimeout(180);

	const previousLine = page.locator('.cm-line').filter({ hasText: 'This line is normal text' });
	await expect(previousLine).not.toHaveClass(/cm-heading/);
	await expect(page.locator('.cm-line').nth(1)).toHaveText('=');

	await page.keyboard.type('= highlight == ');
	await expect(page.locator('.cm-content .md-mark')).toHaveText('highlight');
});

test('setext-style source stays non-heading in read-only and print', async ({ page }) => {
	const yesterday = shiftDate(todayISO(), -1);
	const markdown = [
		'# ATX heading',
		'',
		'Normal paragraph',
		'-',
		'',
		'Normal paragraph two',
		'===',
		'',
		'Normal paragraph three',
		'---',
		'',
		'==Highlight== still works'
	].join('\n');

	await page.goto('/journal');
	await expect(page.locator('.journal-day').first()).toBeVisible();
	await seedJournalNote(page, yesterday, markdown);
	await page.goto('/journal');

	const day = page.locator(`#journal-day-${yesterday}`);
	const body = day.locator('.markdown-body');
	await expect(body.locator('h1')).toHaveText(['ATX heading']);
	await expect(body.locator('h2')).toHaveCount(0);
	await expect(body.locator('hr')).toHaveCount(1);
	await expect(body.locator('.md-mark')).toHaveText('Highlight');
	await expect(body).toContainText('Normal paragraph');
	await expect(body).toContainText('===');

	await page.emulateMedia({ media: 'print' });
	await expect(body.locator('h2')).toHaveCount(0);
	await expect(body.locator('hr')).toHaveCount(1);
	await expect(body.locator('.md-mark')).toHaveText('Highlight');
});

test('bare URLs, autolinks and emails match the read-only renderer', async ({ page }) => {
	const yesterday = shiftDate(todayISO(), -1);
	const markdown = [
		'Bare: https://commonmark.org/',
		'Autolink: <https://commonmark.org/>',
		'Email: <mail@example.com>',
		'Bare email: mail@example.com',
		'WWW: www.example.com'
	].join('\n');

	await page.goto('/journal');
	await expect(page.locator('.journal-day').first()).toBeVisible();
	await seedJournalNote(page, yesterday, markdown);
	await page.goto('/journal');

	const day = page.locator(`#journal-day-${yesterday}`);
	const links = (target: import('@playwright/test').Locator) =>
		target.evaluateAll((anchors) =>
			anchors.map((anchor) => ({
				text: anchor.textContent,
				href: anchor.getAttribute('href')
			}))
		);

	const expected = [
		{ text: 'https://commonmark.org/', href: 'https://commonmark.org/' },
		{ text: 'https://commonmark.org/', href: 'https://commonmark.org/' },
		{ text: 'mail@example.com', href: 'mailto:mail@example.com' },
		{ text: 'mail@example.com', href: 'mailto:mail@example.com' },
		{ text: 'www.example.com', href: 'http://www.example.com' }
	];

	await expect(day.locator('.markdown-body a')).toHaveCount(5);
	expect(await links(day.locator('.markdown-body a'))).toEqual(expected);

	await page.emulateMedia({ media: 'print' });
	expect(await links(day.locator('.markdown-body a'))).toEqual(expected);
	await page.emulateMedia({ media: 'screen' });

	await day.locator('header button').first().click();
	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+Home');
	await expect(day.locator('.cm-content a')).toHaveCount(5);
	expect(await links(day.locator('.cm-content a'))).toEqual(expected);
});

test('reference-style links resolve and definitions collapse in the editor', async ({ page }) => {
	const yesterday = shiftDate(todayISO(), -1);
	const markdown = [
		'[CommonMark][CM] and [the docs][cm].',
		'',
		'[cm]: https://commonmark.org/',
		'',
		'[Shortcut] works.',
		'',
		'[Shortcut]: https://example.com/short',
		'',
		'After the definitions.'
	].join('\n');

	await page.goto('/journal');
	await expect(page.locator('.journal-day').first()).toBeVisible();
	await seedJournalNote(page, yesterday, markdown);
	await page.goto('/journal');

	const day = page.locator(`#journal-day-${yesterday}`);
	const links = (target: import('@playwright/test').Locator) =>
		target.evaluateAll((anchors) =>
			anchors.map((anchor) => ({
				text: anchor.textContent,
				href: anchor.getAttribute('href')
			}))
		);
	const expected = [
		{ text: 'CommonMark', href: 'https://commonmark.org/' },
		{ text: 'the docs', href: 'https://commonmark.org/' },
		{ text: 'Shortcut', href: 'https://example.com/short' }
	];

	await expect(day.locator('.markdown-body a')).toHaveCount(3);
	expect(await links(day.locator('.markdown-body a'))).toEqual(expected);
	await expect(day.locator('.markdown-body')).not.toContainText('[cm]:');

	await page.emulateMedia({ media: 'print' });
	expect(await links(day.locator('.markdown-body a'))).toEqual(expected);
	await page.emulateMedia({ media: 'screen' });

	await day.locator('header button').first().click();
	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
	await expect(day.locator('.cm-content a')).toHaveCount(3);
	expect(await links(day.locator('.cm-content a'))).toEqual(expected);
	await expect(day.locator('.cm-reference-collapsed')).toHaveCount(2);
	await expect(day.locator('.cm-content')).not.toContainText('[cm]:');

	const definitionLine = day.locator('.cm-reference-collapsed').first();
	const box = await definitionLine.boundingBox();
	expect(box).not.toBeNull();
	await page.mouse.click(box!.x + 20, box!.y);
	await expect(day.locator('.cm-content')).toContainText('[cm]: https://commonmark.org/');
});

test('escaped characters render literally on all surfaces', async ({ page }) => {
	const yesterday = shiftDate(todayISO(), -1);
	const markdown = [
		'\\*not italic\\* and \\_not italic\\_ and \\`not code\\`',
		'',
		'\\#not a heading and \\[not a link\\] and \\\\ a literal backslash',
		'',
		'\\*\\*not bold\\*\\*'
	].join('\n');

	await page.goto('/journal');
	await expect(page.locator('.journal-day').first()).toBeVisible();
	await seedJournalNote(page, yesterday, markdown);
	await page.goto('/journal');

	const day = page.locator(`#journal-day-${yesterday}`);
	const body = day.locator('.markdown-body');
	await expect(body.locator('p')).toHaveCount(3);
	await expect(body.locator('p').nth(0)).toHaveText('*not italic* and _not italic_ and `not code`');
	await expect(body.locator('p').nth(1)).toHaveText(
		'#not a heading and [not a link] and \\ a literal backslash'
	);
	await expect(body.locator('p').nth(2)).toHaveText('**not bold**');
	await expect(body.locator('em')).toHaveCount(0);
	await expect(body.locator('code')).toHaveCount(0);
	await expect(body.locator('strong')).toHaveCount(0);

	await page.emulateMedia({ media: 'print' });
	await expect(body.locator('p').nth(0)).toHaveText('*not italic* and _not italic_ and `not code`');
	await page.emulateMedia({ media: 'screen' });

	await day.locator('header button').first().click();
	await day
		.locator('.cm-line')
		.first()
		.click({ position: { x: 150, y: 10 } });
	const editorText = await day.locator('.cm-content').innerText();
	expect(editorText).toContain('*not italic* and _not italic_ and `not code`');
	expect(editorText).toContain('#not a heading and [not a link] and \\ a literal backslash');
	expect(editorText).toContain('**not bold**');
	expect(editorText).not.toContain('\\*');
	expect(editorText).not.toContain('\\_');
	expect(editorText).not.toContain('\\`');
});

test('subscript and superscript match across all surfaces', async ({ page }) => {
	const yesterday = shiftDate(todayISO(), -1);
	const markdown = [
		'H~2~O and x^2^',
		'',
		'~~struck~~ stays strikethrough',
		'',
		'`H~2~O` stays literal'
	].join('\n');

	await page.goto('/journal');
	await expect(page.locator('.journal-day').first()).toBeVisible();
	await seedJournalNote(page, yesterday, markdown);
	await page.goto('/journal');

	const day = page.locator(`#journal-day-${yesterday}`);
	const body = day.locator('.markdown-body');
	await expect(body.locator('sub')).toHaveText('2');
	await expect(body.locator('sup')).toHaveText('2');
	await expect(body.locator('del')).toHaveText('struck');
	await expect(body.locator('code')).toHaveText('H~2~O');
	const style = (target: import('@playwright/test').Locator) =>
		target.evaluate((el) => {
			const computed = getComputedStyle(el);
			return {
				fontSize: computed.fontSize,
				lineHeight: computed.lineHeight,
				verticalAlign: computed.verticalAlign
			};
		});
	const previewSub = await style(body.locator('sub'));
	const previewSup = await style(body.locator('sup'));

	await page.emulateMedia({ media: 'print' });
	expect(await style(body.locator('sub'))).toEqual(previewSub);
	expect(await style(body.locator('sup'))).toEqual(previewSup);
	await page.emulateMedia({ media: 'screen' });

	await day.locator('header button').first().click();
	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
	const editorSub = day.locator('.cm-content sub');
	const editorSup = day.locator('.cm-content sup');
	await expect(editorSub).toHaveText('2');
	await expect(editorSup).toHaveText('2');
	expect(await style(editorSub)).toEqual(previewSub);
	expect(await style(editorSup)).toEqual(previewSup);
	await expect(day.locator('.cm-content .cm-code')).toContainText('H~2~O');
});

test('tags stay text while ATX headings still render', async ({ page }) => {
	const yesterday = shiftDate(todayISO(), -1);
	const markdown = [
		'#tag and #another-tag',
		'',
		'# A heading',
		'',
		'#tag after a heading',
		'',
		'## Another heading',
		'',
		'##tag after an h2'
	].join('\n');

	await page.goto('/journal');
	await expect(page.locator('.journal-day').first()).toBeVisible();
	await seedJournalNote(page, yesterday, markdown);
	await page.goto('/journal');

	const day = page.locator(`#journal-day-${yesterday}`);
	const body = day.locator('.markdown-body');
	await expect(body.locator('h1')).toHaveText(['A heading']);
	await expect(body.locator('h2')).toHaveText(['Another heading']);
	await expect(body).toContainText('#tag and #another-tag');
	await expect(body).toContainText('#tag after a heading');
	await expect(body).toContainText('##tag after an h2');
	await expect(body.locator('p')).toHaveCount(3);

	await page.emulateMedia({ media: 'print' });
	await expect(body.locator('h1')).toHaveText(['A heading']);
	await expect(body.locator('h2')).toHaveText(['Another heading']);
	await expect(body.locator('p')).toHaveCount(3);
	await page.emulateMedia({ media: 'screen' });

	await day.locator('header button').first().click();
	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
	const line = (text: string) => day.locator('.cm-line').filter({ hasText: text }).first();
	await expect(line('#tag and #another-tag')).not.toHaveClass(/cm-heading/);
	await expect(line('#tag after a heading')).not.toHaveClass(/cm-heading/);
	await expect(line('##tag after an h2')).not.toHaveClass(/cm-heading/);
	await expect(line('A heading')).toHaveClass(/cm-heading-1/);
	await expect(line('Another heading')).toHaveClass(/cm-heading-2/);
	expect(await line('#tag and #another-tag').evaluate((el) => getComputedStyle(el).fontSize)).toBe(
		'16px'
	);
	expect(await line('A heading').evaluate((el) => getComputedStyle(el).fontSize)).toBe('30px');
	expect(await line('Another heading').evaluate((el) => getComputedStyle(el).fontSize)).toBe(
		'24px'
	);
});

test('task date chips still render in the read-only view', async ({ page }) => {
	const yesterday = shiftDate(todayISO(), -1);
	await page.goto('/journal');
	await expect(page.locator('.journal-day').first()).toBeVisible();
	await seedJournalNote(page, yesterday, '- [ ] Submit the report @due(2026-12-18)');
	await page.goto('/journal');

	const chip = page.locator(`#journal-day-${yesterday} .md-task-date`);
	await expect(chip).toHaveCount(1);
	await expect(chip).toHaveAttribute('data-task-date', 'due');
	await expect(chip).toHaveText('Due Dec 18');
});

test('inline highlight renders in the editor, read-only and print', async ({ page }) => {
	const yesterday = shiftDate(todayISO(), -1);

	await page.goto('/journal');
	await expect(page.locator('.journal-day').first()).toBeVisible();
	await seedJournalNote(page, yesterday, highlightSample);
	await page.goto('/journal');

	const day = page.locator(`#journal-day-${yesterday}`);
	const previewMarks = day.locator('.markdown-body .md-mark');
	await expect(previewMarks).toHaveCount(2);
	await expect(previewMarks.first()).toHaveText('Highlighted text');
	await expect(previewMarks.nth(1).locator('strong')).toHaveText('Bold inside');
	await expect(previewMarks.nth(1).locator('em')).toHaveText('italic');
	await expect(day.locator('.markdown-body code')).toHaveText('==not highlighted==');
	await expect(day.locator('.markdown-body')).toContainText('==unclosed');

	const previewMetrics = await markMetrics(previewMarks.first());

	await page.emulateMedia({ media: 'print' });
	const printMetrics = await markMetrics(previewMarks.first());
	expect(printMetrics).toEqual(previewMetrics);
	await page.emulateMedia({ media: 'screen' });

	await day.locator('header button').first().click();
	const editorMarks = day.locator('.cm-content .md-mark');
	await expect(editorMarks).toHaveCount(2);
	await expect(editorMarks.first()).toHaveText('Highlighted text');

	const editorMetrics = await markMetrics(editorMarks.first());
	expect(editorMetrics.background).toBe(previewMetrics.background);
	expect(editorMetrics.font).toBe(previewMetrics.font);
	expect(editorMetrics.padding).toBe(previewMetrics.padding);
	expect(editorMetrics.width).toBeCloseTo(previewMetrics.width, 1);
});
