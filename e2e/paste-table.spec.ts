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

test('pasting an Excel-style HTML table converts it instead of importing the bitmap preview', async ({
	page
}) => {
	await createNote(page, 'Paste Excel Table');

	await pasteClipboard(page, {
		html: `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
			<table border="1">
				<tr><td>Name</td><td>Score</td></tr>
				<tr><td>Ada | Lovelace</td><td>42</td></tr>
			</table>
		</body></html>`,
		text: 'Name\tScore\r\nAda | Lovelace\t42\r\n',
		files: [{ name: 'image.png', type: 'image/png', base64: png }]
	});

	await expect(page.locator('.cm-renderBlock table')).toBeVisible();
	await expect
		.poll(() => readNoteMarkdown(page, 'paste-excel-table'))
		.toContain('| Name | Score |\n| :-- | :-- |\n| Ada \\| Lovelace | 42 |');
	expect(await readNoteMarkdown(page, 'paste-excel-table')).not.toContain('attachments/');
});

test('pasting Numbers-style TSV with an unsupported TIFF preview creates a table', async ({
	page
}) => {
	await createNote(page, 'Paste Numbers Table');

	await pasteClipboard(page, {
		text: 'Item\tQty\r\nApples\t3\r\nOranges\t5\r\n',
		files: [
			{
				name: 'image.tiff',
				type: 'image/tiff',
				base64: Buffer.from('II*\u0000fake-tiff').toString('base64')
			}
		]
	});

	await expect(page.locator('.cm-renderBlock table')).toBeVisible();
	await expect
		.poll(() => readNoteMarkdown(page, 'paste-numbers-table'))
		.toContain('| Item | Qty |\n| --- | --- |\n| Apples | 3 |\n| Oranges | 5 |');
	expect(await readNoteMarkdown(page, 'paste-numbers-table')).not.toContain('attachments/');
});

test('pasting plain text beside an unsupported image keeps the text', async ({ page }) => {
	await createNote(page, 'Paste Single Cell');

	await pasteClipboard(page, {
		text: 'Only one value',
		files: [
			{
				name: 'image.tiff',
				type: 'image/tiff',
				base64: Buffer.from('II*\u0000fake-tiff').toString('base64')
			}
		]
	});

	await expect(page.locator('.cm-content')).toContainText('Only one value');
	await expect.poll(() => readNoteMarkdown(page, 'paste-single-cell')).toContain('Only one value');
	expect(await readNoteMarkdown(page, 'paste-single-cell')).not.toContain('attachments/');
});

test('pasting a copied image still stores and inserts an attachment', async ({ page }) => {
	await createNote(page, 'Paste Image File');

	await pasteClipboard(page, {
		files: [{ name: 'image.png', type: 'image/png', base64: png }]
	});

	await expect(page.locator('.cm-renderBlock img, .attachment-image img').first()).toHaveAttribute(
		'src',
		/^blob:/
	);
	await expect.poll(() => readNoteMarkdown(page, 'paste-image-file')).toContain('attachments/');
});
