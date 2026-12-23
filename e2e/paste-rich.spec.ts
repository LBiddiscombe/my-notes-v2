import { expect, test, type Page } from '@playwright/test';

const png = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lp3JXwAAAABJRU5ErkJggg==',
	'base64'
).toString('base64');

interface ClipboardFile {
	name: string;
	type: string;
	base64: string;
}

async function createNote(page: Page, title: string) {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.locator('#note-title').fill(title);
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page.locator('.cm-content')).toBeVisible();
	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
}

async function pasteClipboard(
	page: Page,
	data: { html?: string; text?: string; files?: ClipboardFile[] }
) {
	await page.locator('.cm-content').evaluate((element, payload) => {
		const transfer = new DataTransfer();
		if (payload.html) transfer.setData('text/html', payload.html);
		if (payload.text) transfer.setData('text/plain', payload.text);
		for (const file of payload.files ?? []) {
			const binary = atob(file.base64);
			const bytes = new Uint8Array(binary.length);
			for (let index = 0; index < binary.length; index += 1) {
				bytes[index] = binary.charCodeAt(index);
			}
			transfer.items.add(new File([bytes], file.name, { type: file.type }));
		}

		element.dispatchEvent(
			new ClipboardEvent('paste', {
				clipboardData: transfer,
				bubbles: true,
				cancelable: true
			})
		);
	}, data);
}

async function readNoteMarkdown(page: Page, slug: string): Promise<string> {
	return page.evaluate(
		(noteSlug) =>
			new Promise<string>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () =>
					reject(request.error ?? new Error('Could not open the notes database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('notes', 'readonly');
					const note = transaction.objectStore('notes').index('slug').get(noteSlug);
					note.onsuccess = () => {
						const value = note.result as { markdown?: string } | undefined;
						database.close();
						resolve(value?.markdown ?? '');
					};
					note.onerror = () => {
						database.close();
						reject(note.error ?? new Error('Could not read the note'));
					};
				};
			}),
		slug
	);
}

async function countAttachments(page: Page): Promise<number> {
	return page.evaluate(
		() =>
			new Promise<number>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () =>
					reject(request.error ?? new Error('Could not open the notes database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('attachments', 'readonly');
					const count = transaction.objectStore('attachments').count();
					count.onsuccess = () => {
						const value = count.result;
						database.close();
						resolve(value);
					};
					count.onerror = () => {
						database.close();
						reject(count.error ?? new Error('Could not count attachments'));
					};
				};
			})
	);
}

test('converts structured rich HTML into canonical Markdown', async ({ page }) => {
	await createNote(page, 'Paste Rich Html');

	await pasteClipboard(page, {
		html: `<h2>Section</h2>
			<p><b>Bold</b>, <i>italic</i>, <s>strike</s>, <mark>highlight</mark>, H<sub>2</sub>O, x<sup>2</sup>, <code>inline</code></p>
			<ul><li>One</li><li>Two</li></ul>
			<ol><li>First</li><li>Second</li></ol>
			<blockquote><p>Quoted</p></blockquote>
			<pre><code class="language-js">const x = 1;</code></pre>
			<p><a href="https://example.com">External</a> <a href="/notes/other">Internal</a> <a href="javascript:alert(1)">Unsafe</a></p>
			<p>Before</p>
			<table><tbody><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></tbody></table>
			<p>After</p>`,
		text: 'Section\nBold, italic, strike, highlight, H2O, x2, inline\nOne\nTwo\nFirst\nSecond\nQuoted\nconst x = 1;\nExternal Internal Unsafe\nBefore\nA B\n1 2\nAfter'
	});

	await expect.poll(() => readNoteMarkdown(page, 'paste-rich-html')).toContain('## Section');
	const markdown = await readNoteMarkdown(page, 'paste-rich-html');
	expect(markdown).toContain(
		'**Bold**, *italic*, ~~strike~~, ==highlight==, H~2~O, x^2^, `inline`'
	);
	expect(markdown).toContain('- One\n- Two');
	expect(markdown).toContain('1. First\n2. Second');
	expect(markdown).toContain('> Quoted');
	expect(markdown).toContain('```js\nconst x = 1;\n```');
	expect(markdown).toContain('[External](https://example.com) [Internal](/notes/other) Unsafe');
	expect(markdown).toContain('Before\n\n| A | B |\n| :-- | :-- |\n| 1 | 2 |\n\nAfter');
});

test('imports embedded images once and deduplicates identical data URLs', async ({ page }) => {
	await createNote(page, 'Paste Embedded Images');
	const before = await countAttachments(page);

	await pasteClipboard(page, {
		html: `<p>Before <img src="data:image/png;base64,${png}" alt="Dot"> and <img src="data:image/png;base64,${png}" alt="Second"> After</p>`
	});

	await expect
		.poll(() => readNoteMarkdown(page, 'paste-embedded-images'))
		.toMatch(/!\[Dot\]\(attachments\//);
	const markdown = await readNoteMarkdown(page, 'paste-embedded-images');
	const paths = [...markdown.matchAll(/attachments\/[^)]+/g)].map((match) => match[0]);
	expect(paths).toHaveLength(2);
	expect(paths[0]).toBe(paths[1]);
	expect(markdown).toContain('![Second](');
	expect((await countAttachments(page)) - before).toBe(1);
});

test('drops remote images with alt/link fallback and saves no attachments', async ({ page }) => {
	await createNote(page, 'Paste Remote Image');
	const before = await countAttachments(page);

	const requests: string[] = [];
	page.on('request', (request) => requests.push(request.url()));

	await pasteClipboard(page, {
		html: `<p><img src="https://cdn.example/a.png" alt="Remote"> <a href="https://example.com/page"><img src="https://cdn.example/b.png" alt="Linked"></a></p>`
	});

	await expect
		.poll(() => readNoteMarkdown(page, 'paste-remote-image'))
		.toContain('Remote [Linked](https://example.com/page)');
	expect(await readNoteMarkdown(page, 'paste-remote-image')).not.toContain('attachments/');
	expect(requests.some((url) => url.includes('cdn.example'))).toBe(false);
	expect(await countAttachments(page)).toBe(before);
});

test('keeps literal Markdown when the HTML flavour is only boilerplate', async ({ page }) => {
	await createNote(page, 'Paste Boilerplate');

	await pasteClipboard(page, {
		html: '<span><div>literal **stars** and # hash</div></span>',
		text: 'literal **stars** and # hash'
	});

	await expect
		.poll(() => readNoteMarkdown(page, 'paste-boilerplate'))
		.toContain('literal **stars** and # hash');
	const markdown = await readNoteMarkdown(page, 'paste-boilerplate');
	expect(markdown).not.toContain('\\*\\*stars');
});

test('Cmd/Ctrl+Shift+V bypasses rich HTML conversion', async ({ page }) => {
	await createNote(page, 'Paste Plain Shortcut');

	await page.locator('.cm-content').evaluate((element) => {
		element.dispatchEvent(
			new KeyboardEvent('keydown', {
				key: 'v',
				code: 'KeyV',
				metaKey: true,
				shiftKey: true,
				bubbles: true,
				cancelable: true
			})
		);
	});
	await pasteClipboard(page, {
		html: '<p><strong>Rich</strong></p>',
		text: 'plain *source*'
	});

	await expect
		.poll(() => readNoteMarkdown(page, 'paste-plain-shortcut'))
		.toContain('plain *source*');
	expect(await readNoteMarkdown(page, 'paste-plain-shortcut')).not.toContain('**Rich**');
});

test('keeps pasted rich blocks inside the current blockquote', async ({ page }) => {
	await createNote(page, 'Paste Blockquote Context');
	await pasteClipboard(page, { text: '> Existing' });
	await expect
		.poll(() => readNoteMarkdown(page, 'paste-blockquote-context'))
		.toContain('> Existing');

	await pasteClipboard(page, {
		html: '<h2>Quoted heading</h2><p>Quoted para</p>',
		text: 'Quoted heading\nQuoted para'
	});

	await expect
		.poll(() => readNoteMarkdown(page, 'paste-blockquote-context'))
		.toContain('> Existing\n>\n> ## Quoted heading\n>\n> Quoted para');
});

test('pastes rich HTML as plain text inside a fenced code block', async ({ page }) => {
	await createNote(page, 'Paste Code Context');
	await page.keyboard.insertText('```js\n\n```');
	await page.keyboard.press('ArrowUp');

	await pasteClipboard(page, {
		html: '<p><strong>const x = 1;</strong></p>',
		text: 'const x = 1;'
	});

	await expect
		.poll(() => readNoteMarkdown(page, 'paste-code-context'))
		.toContain('```js\nconst x = 1;\n```');
	const markdown = await readNoteMarkdown(page, 'paste-code-context');
	expect(markdown).not.toContain('**const x = 1;**');
});

test('flattens rich paste inside a table cell', async ({ page }) => {
	await createNote(page, 'Paste Table Cell');
	await page.keyboard.insertText('| A | B |\n| --- | --- |\n| x | y |');

	await pasteClipboard(page, {
		html: '<p><strong>One</strong><br>two | three</p>',
		text: 'One\ntwo | three'
	});

	await expect
		.poll(() => readNoteMarkdown(page, 'paste-table-cell'))
		.toContain('| x | y**One**<br>two \\| three |');
	expect(await readNoteMarkdown(page, 'paste-table-cell')).not.toContain('\n\n**One**');
});
