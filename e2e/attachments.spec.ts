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

const png = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lp3JXwAAAABJRU5ErkJggg==',
	'base64'
);

test('attachments upload into the journal and render previews', async ({ page }) => {
	const today = todayISO();
	const yesterday = shiftDate(today, -1);

	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toHaveCount(1);
	await page.locator(`#journal-day-${yesterday} header button`).first().click();
	await expect(page.locator(`#journal-day-${yesterday} .cm-content`)).toBeFocused();

	await page.locator(`#journal-day-${yesterday} input[type="file"]`).setInputFiles([
		{ name: 'diagram.png', mimeType: 'image/png', buffer: png },
		{ name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') }
	]);
	await page.waitForTimeout(900);

	await page.locator(`#journal-day-${today} header button`).first().click();
	const day = page.locator(`#journal-day-${yesterday}`);
	await expect(day.locator('.attachment-image img')).toHaveAttribute('src', /^blob:/);
	await expect(day.locator('.attachment-file')).toContainText('report.pdf');
	await expect(day.locator('.attachment-resize-handle')).toHaveCount(0);
	await expect(day.locator('.attachment-pill')).toHaveCount(0);
});

test('file attachments render as one card in the editor and read-only render', async ({ page }) => {
	const yesterday = shiftDate(todayISO(), -1);

	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.locator('#note-title').fill('File Card Parity');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page.locator('.cm-content')).toBeVisible();

	const chooserPromise = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Insert image or file' }).click();
	const chooser = await chooserPromise;
	await chooser.setFiles({
		name: 'sample-file.txt',
		mimeType: 'text/plain',
		buffer: Buffer.from('A sample file attachment.')
	});

	const editorCard = page.locator('.cm-content .attachment-file').first();
	await expect(editorCard).toContainText('sample-file.txt');
	await expect(editorCard.locator('a')).toHaveAttribute('href', /^blob:/);
	await expect(editorCard.locator('a')).toHaveAttribute('target', '_blank');
	await expect(page.locator('.cm-content a.md-link')).toHaveCount(0);
	await page.waitForTimeout(900);

	const path = await page.evaluate(
		() =>
			new Promise<string>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () => reject(request.error ?? new Error('Could not open database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('notes', 'readonly');
					const get = transaction.objectStore('notes').getAll();
					get.onsuccess = () => {
						const note = (get.result as Array<{ markdown: string }>).find((entry) =>
							entry.markdown.includes('sample-file.txt')
						);
						database.close();
						resolve(note?.markdown.match(/\((attachments\/[^)]+)\)/)?.[1] ?? '');
					};
				};
			})
	);
	expect(path).toMatch(/^attachments\/.+\/sample-file\.txt$/);

	const editorBox = await editorCard.evaluate((el) => {
		const rect = el.getBoundingClientRect();
		return { width: rect.width, height: rect.height };
	});

	await seedJournalNote(page, yesterday, `[A read-only copy](${path})`);
	await page.goto('/journal');
	await page.locator('.journal-day').first().waitFor();

	const readOnlyCard = page.locator(`#journal-day-${yesterday} .attachment-file`);
	await expect(readOnlyCard).toContainText('sample-file.txt');
	const readOnlyBox = await readOnlyCard.evaluate((el) => {
		const rect = el.getBoundingClientRect();
		return { width: rect.width, height: rect.height };
	});
	expect(readOnlyBox.width).toBeCloseTo(editorBox.width, 1);
	expect(readOnlyBox.height).toBeCloseTo(editorBox.height, 1);

	await page.emulateMedia({ media: 'print' });
	await expect(readOnlyCard).toBeVisible();
	const printStyle = await readOnlyCard.evaluate((el) => {
		const style = getComputedStyle(el);
		return { display: style.display, borderRadius: style.borderRadius };
	});
	expect(printStyle.display).toBe('inline-flex');
	expect(printStyle.borderRadius).toBe('12px');
});

test('image presentation presets persist in the page note editor', async ({ page }) => {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.locator('#note-title').fill('Present Image');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page.locator('.cm-content')).toBeVisible();

	const chooserPromise = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Insert image or file' }).click();
	const chooser = await chooserPromise;
	await chooser.setFiles({
		name: 'editor.png',
		mimeType: 'image/png',
		buffer: png
	});
	await page.waitForTimeout(900);
	await page.keyboard.press('ControlOrMeta+Home');

	const imageWrapper = page.locator('.attachment-image').first();
	await expect(imageWrapper.locator('img')).toBeVisible();
	await imageWrapper.hover();
	await page.getByRole('button', { name: '50% width' }).click();
	const renderWrapper = page.locator('.attachment-render').first();
	await expect(renderWrapper).toHaveAttribute('data-width', '50');
	await imageWrapper.hover();
	await page.getByRole('button', { name: 'Align image centre' }).click();
	await expect(renderWrapper).toHaveAttribute('data-align', 'center');

	await page.waitForTimeout(300);
	const widths = await renderWrapper.evaluate((render) => {
		const image = render.querySelector('.attachment-image');
		const img = image?.querySelector('img');
		if (!image || !img) return null;
		return {
			render: render.getBoundingClientRect().width,
			image: image.getBoundingClientRect().width,
			img: img.getBoundingClientRect().width,
			natural: img.naturalWidth
		};
	});
	expect(widths).not.toBeNull();
	expect(widths!.image / widths!.render).toBeCloseTo(0.5, 1);
	expect(widths!.img).toBeCloseTo(widths!.image, 0);
	expect(widths!.img).toBeGreaterThan(widths!.natural);

	await page.waitForTimeout(900);
	const saved = await page.evaluate(async () => {
		const database = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('my-notes-v2');
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error ?? new Error('Could not open database'));
		});
		const notes = await new Promise<Array<{ markdown: string }>>((resolve, reject) => {
			const transaction = database.transaction('notes', 'readonly');
			const request = transaction.objectStore('notes').getAll();
			request.onsuccess = () => resolve(request.result as Array<{ markdown: string }>);
			request.onerror = () => reject(request.error ?? new Error('Could not read notes'));
		});
		return notes.find((note) => note.markdown.includes('w=50&a=center'))?.markdown;
	});
	expect(saved).toContain('?w=50&a=center');

	await page.reload();
	await page.waitForTimeout(500);
	await page.locator('.cm-content').click({ position: { x: 10, y: 10 } });
	await expect(page.locator('.attachment-render').first()).toHaveAttribute('data-width', '50');
	await expect(page.locator('.attachment-render').first()).toHaveAttribute('data-align', 'center');
});

test('unsafe attachments render as download-only cards', async ({ page }) => {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.getByLabel('Title').fill('Unsafe Attachment');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page.locator('.cm-content')).toBeVisible();

	const chooserPromise = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Insert image or file' }).click();
	const chooser = await chooserPromise;
	await chooser.setFiles({
		name: 'danger.html',
		mimeType: 'text/html',
		buffer: Buffer.from('<script>alert("no")</script>')
	});

	const card = page.locator('a.attachment-download-only');
	await expect(card).toContainText('danger.html');
	await expect(card).toContainText('Download only');
	await expect(card).toHaveAttribute('download', 'danger.html');
	await expect(card).not.toHaveAttribute('target', '_blank');
});

test('broken file and image attachments can be replaced from a preview', async ({ page }) => {
	const yesterday = shiftDate(todayISO(), -1);
	const markdown = [
		'A missing file and image.',
		'',
		'[Old report](attachments/missing-id/report.pdf)',
		'',
		'![Old image](attachments/missing-id/photo.png)'
	].join('\n');

	await page.goto('/notes');
	await expect(page.getByRole('heading', { name: 'All notes' })).toBeVisible();
	await seedJournalNote(page, yesterday, markdown);

	await page.goto('/journal');
	await page.locator('.journal-day').first().waitFor();

	const day = page.locator(`#journal-day-${yesterday}`);
	await expect(day.getByText('A missing file and image.')).toBeVisible();
	await expect(day.locator('.attachment-broken')).toHaveCount(2);

	const fileCard = day.locator('.attachment-broken').filter({ hasText: 'report.pdf' });
	const fileChooserPromise = page.waitForEvent('filechooser');
	await fileCard.getByRole('button', { name: /Replace missing file/ }).click();
	const fileChooser = await fileChooserPromise;
	await fileChooser.setFiles({
		name: 'replacement.pdf',
		mimeType: 'application/pdf',
		buffer: Buffer.from('%PDF-1.4 replacement')
	});

	await expect(day.locator('.attachment-file')).toContainText('replacement.pdf');
	await expect(day.locator('.attachment-broken').filter({ hasText: 'report.pdf' })).toHaveCount(0);

	const imageCard = day.locator('.attachment-broken').filter({ hasText: 'photo.png' });
	const imageChooserPromise = page.waitForEvent('filechooser');
	await imageCard.getByRole('button', { name: /Replace missing image/ }).click();
	const imageChooser = await imageChooserPromise;
	await imageChooser.setFiles({
		name: 'replacement.png',
		mimeType: 'image/png',
		buffer: png
	});

	await expect(day.locator('.attachment-image img')).toHaveAttribute('src', /^blob:/);
	await expect(day.locator('.attachment-broken')).toHaveCount(0);
});

test('broken attachments can be replaced from the page note editor', async ({ page }) => {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.locator('#note-title').fill('Repair In Editor');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page.locator('.cm-content')).toBeVisible();

	await page.locator('.cm-content').click();
	await page.keyboard.type('[Old report](attachments/missing-id/report.pdf)');
	await page.locator('.cm-content').click({ position: { x: 10, y: 10 } });

	const card = page.locator('.attachment-broken').filter({ hasText: 'report.pdf' });
	await expect(card).toBeVisible();

	const chooserPromise = page.waitForEvent('filechooser');
	await card.getByRole('button', { name: /Replace missing file/ }).click();
	const chooser = await chooserPromise;
	await chooser.setFiles({
		name: 'replacement.pdf',
		mimeType: 'application/pdf',
		buffer: Buffer.from('%PDF-1.4 replacement')
	});

	await expect(page.locator('.attachment-broken')).toHaveCount(0);
	await expect(page.locator('.cm-content .attachment-file')).toContainText('replacement.pdf');
	await expect(page.locator('.cm-content .attachment-file a')).toHaveAttribute('href', /^blob:/);

	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('\n\n![Missing](attachments/missing-id/pic.png)');
	await page.locator('.cm-content').click({ position: { x: 10, y: 10 } });

	const imageCard = page.locator('.attachment-broken').filter({ hasText: 'pic.png' });
	await expect(imageCard).toBeVisible();

	const imageChooserPromise = page.waitForEvent('filechooser');
	await imageCard.getByRole('button', { name: /Replace missing image/ }).click();
	const imageChooser = await imageChooserPromise;
	await imageChooser.setFiles({
		name: 'replacement-image.png',
		mimeType: 'image/png',
		buffer: png
	});

	await expect(page.locator('.attachment-broken')).toHaveCount(0);
	await expect(page.locator('.attachment-image img')).toHaveAttribute('src', /^blob:/);
});

test('rendered HTML blocks strip event handlers in the editor', async ({ page }) => {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.locator('#note-title').fill('XSS Check');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page.locator('.cm-content')).toBeVisible();

	await page.locator('.cm-content').click();
	await page.keyboard.type('<img src="x" onerror="window.__xss = 1">');
	await page.keyboard.press('Enter');
	await page.keyboard.press('Enter');
	await page.locator('.cm-renderBlock').first().waitFor();
	await page.waitForTimeout(500);

	expect(
		await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)
	).toBeUndefined();
});

test('non-image HTML blocks render sanitised in the editor and read-only render', async ({
	page
}) => {
	const yesterday = shiftDate(todayISO(), -1);
	const markdown = [
		'<details>',
		'\t<summary>Raw HTML block</summary>',
		'\t<p>This is <strong>HTML</strong>, not Markdown.</p>',
		'\t<script>',
		"\t\talert('this must never run');",
		'\t</script>',
		'</details>',
		'',
		'After the block.'
	].join('\n');

	let dialogs = 0;
	page.on('dialog', async (dialog) => {
		dialogs += 1;
		await dialog.dismiss();
	});

	await page.goto('/journal');
	await expect(page.locator('.journal-day').first()).toBeVisible();
	await seedJournalNote(page, yesterday, markdown);
	await page.goto('/journal');

	const day = page.locator(`#journal-day-${yesterday}`);
	const previewDetails = day.locator('.markdown-body details');
	await expect(previewDetails).toBeVisible();
	await expect(previewDetails.locator('summary')).toHaveText('Raw HTML block');
	await expect(day.locator('.markdown-body script')).toHaveCount(0);

	const previewHeight = await previewDetails.evaluate((el) => el.getBoundingClientRect().height);
	expect(previewHeight).toBeGreaterThan(0);

	await page.emulateMedia({ media: 'print' });
	await expect(previewDetails).toBeVisible();
	const printHeight = await previewDetails.evaluate((el) => el.getBoundingClientRect().height);
	expect(printHeight).toBeCloseTo(previewHeight, 0);
	await page.emulateMedia({ media: 'screen' });

	await day.locator('header button').first().click();
	const editorDetails = day.locator('.cm-renderBlock details');
	await expect(editorDetails).toBeVisible();
	await expect(editorDetails.locator('summary')).toHaveText('Raw HTML block');
	await expect(day.locator('.cm-renderBlock script')).toHaveCount(0);

	const editorHeight = await editorDetails.evaluate((el) => el.getBoundingClientRect().height);
	expect(editorHeight).toBeCloseTo(previewHeight, 0);

	await editorDetails.locator('summary').click();
	await expect(day.locator('.cm-renderBlock details')).toHaveCount(0);
	await expect(day.locator('.cm-content')).toContainText('<details>');
	expect(dialogs).toBe(0);
});

test('attachments viewer groups usage, copies Markdown, replaces content and deletes unused files', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.goto('/attachments');
	await expect(page.locator('h1')).toHaveText('Attachments');

	const navLinks = await page.locator('aside nav a').allTextContents();
	expect(navLinks.map((text) => text.trim())).toEqual([
		'Journal',
		'Notes',
		'Tasks',
		'Tags',
		'Bookmarks',
		'Attachments',
		'Trash'
	]);

	const imagePath = await page.evaluate(
		() =>
			new Promise<string>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () => reject(request.error ?? new Error('Could not open database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('notes', 'readonly');
					const getAll = transaction.objectStore('notes').getAll();
					getAll.onsuccess = () => {
						const kitchen = (getAll.result as Array<{ slug?: string; markdown: string }>).find(
							(item) => item.slug === 'kitchen-sink'
						);
						database.close();
						resolve(kitchen?.markdown.match(/!\[[^\]]*\]\((attachments\/[^)?#\s]+)/)?.[1] ?? '');
					};
				};
			})
	);
	expect(imagePath).toMatch(/^attachments\/.+\/kitchen-sink\.svg$/);
	const imageId = imagePath.split('/')[1];

	await page.evaluate(
		({ imagePath }) =>
			new Promise<void>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () => reject(request.error ?? new Error('Could not open database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction(['notes', 'attachments'], 'readwrite');
					const notes = transaction.objectStore('notes');
					const attachments = transaction.objectStore('attachments');
					const now = new Date();
					notes.add({
						kind: 'page',
						slug: 'attachment-copy',
						markdown: `# Attachment Copy\n\n![Shared](${imagePath})`,
						createdAt: now,
						updatedAt: now
					});
					notes.add({
						kind: 'page',
						slug: 'missing-note',
						markdown: '# Missing Note\n\n![Missing](attachments/missing-id/pic.png)',
						createdAt: now,
						updatedAt: now
					});
					const trashBlob = new Blob(['trash'], { type: 'text/plain' });
					attachments.add({
						id: 'trash-only-id',
						filename: 'trash-only.txt',
						mime: 'text/plain',
						size: trashBlob.size,
						hash: 'trash-only-hash',
						blob: trashBlob,
						createdAt: now
					});
					notes.add({
						kind: 'page',
						slug: 'trashed-attachment-note',
						markdown: '# Trashed\n\n[Trash](attachments/trash-only-id/trash-only.txt)',
						createdAt: now,
						updatedAt: now,
						deletedAt: now
					});
					transaction.oncomplete = () => {
						database.close();
						resolve();
					};
					transaction.onerror = () => {
						database.close();
						reject(transaction.error ?? new Error('Could not seed attachment fixtures'));
					};
				};
			}),
		{ imagePath }
	);

	await page.reload();
	await expect(page.locator('h1')).toHaveText('Attachments');
	await expect(page.getByText('Shared · used in 2 notes')).toBeVisible();
	await expect(page.getByText('Only in Trash')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Missing references' })).toBeVisible();
	await expect(page.getByText('attachments/missing-id/pic.png')).toBeVisible();

	await page.evaluate(async () => {
		const modulePath: string = '/src/lib/db/db.ts';
		const { db } = (await import(/* @vite-ignore */ modulePath)) as {
			db: {
				attachments: {
					add: (attachment: Record<string, unknown>) => Promise<string>;
				};
			};
		};
		const blob = new Blob(['orphan'], { type: 'text/plain' });
		await db.attachments.add({
			id: 'orphan-id',
			filename: 'orphan.txt',
			mime: 'text/plain',
			size: blob.size,
			hash: 'orphan-hash',
			blob,
			createdAt: new Date()
		});
	});
	await expect(page.getByText('Unreferenced')).toBeVisible();

	await page
		.locator('main button[data-attachment-id]')
		.filter({ hasText: 'kitchen-sink.svg' })
		.click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.locator('h2')).toHaveText('kitchen-sink.svg');
	await expect(dialog.getByText('Used in 2 notes')).toBeVisible();
	await dialog.getByRole('button', { name: 'Copy link' }).click();
	await expect(dialog.getByRole('button', { name: /Copied/ })).toBeVisible();
	const copied = await page.evaluate(() => navigator.clipboard.readText());
	expect(copied).toContain(`![kitchen-sink](${imagePath})`);

	const chooserPromise = page.waitForEvent('filechooser');
	await dialog.getByRole('button', { name: 'Replace attachment' }).click();
	const chooser = await chooserPromise;
	await chooser.setFiles({ name: 'updated.png', mimeType: 'image/png', buffer: png });
	await expect(dialog.getByRole('heading', { name: 'Replace attachment?' })).toBeVisible();
	await expect(dialog.getByText('Updates this attachment in 2 notes.')).toBeVisible();
	await dialog.getByRole('button', { name: 'Replace attachment' }).click();
	await expect(dialog.locator('h2')).toHaveText('updated.png');
	await expect(page.getByText(/Replaced attachment .* 2 notes updated/)).toBeVisible();

	const rewritten = await page.evaluate(
		({ imageId }) =>
			new Promise<{ updated: string[]; kitchenSink: string }>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () => reject(request.error ?? new Error('Could not open database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('notes', 'readonly');
					const getAll = transaction.objectStore('notes').getAll();
					getAll.onsuccess = () => {
						const notes = getAll.result as Array<{ slug?: string; markdown: string }>;
						database.close();
						resolve({
							kitchenSink: notes.find((note) => note.slug === 'kitchen-sink')?.markdown ?? '',
							updated: notes
								.filter((note) => note.markdown.includes(`attachments/${imageId}/updated.png`))
								.map((note) => note.slug ?? '')
						});
					};
				};
			}),
		{ imageId }
	);
	expect(rewritten.updated.sort()).toEqual(['attachment-copy', 'kitchen-sink']);
	expect(rewritten.kitchenSink).toContain(`attachments/${imageId}/updated.png`);
	expect(rewritten.kitchenSink).not.toContain('kitchen-sink.svg');

	await dialog.getByRole('button', { name: 'Close' }).click();
	await page.locator('main button[data-attachment-id]').filter({ hasText: 'orphan.txt' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete attachment' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete attachment' }).click();
	await expect(page.getByText(/Deleted unused attachment .*orphan\.txt/)).toBeVisible();
	await expect(
		page.locator('main button[data-attachment-id]').filter({ hasText: 'orphan.txt' })
	).toHaveCount(0);
	await expect(page.getByText('Only in Trash')).toBeVisible();
});
