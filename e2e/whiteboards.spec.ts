import { expect, test, type Page } from '@playwright/test';

interface StoredWhiteboardState {
	notes: Array<{ markdown: string }>;
	attachments: Array<{ id: string; filename: string; hash: string; mime: string }>;
	whiteboards: Array<{ attachmentId: string; provider: string; source: unknown }>;
}

async function readWhiteboardState(page: Page): Promise<StoredWhiteboardState> {
	return page.evaluate(
		() =>
			new Promise<StoredWhiteboardState>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () =>
					reject(request.error ?? new Error('Could not open the notes database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction(
						['notes', 'attachments', 'whiteboards'],
						'readonly'
					);
					const notes = transaction.objectStore('notes').getAll();
					const attachments = transaction.objectStore('attachments').getAll();
					const whiteboards = transaction.objectStore('whiteboards').getAll();
					transaction.oncomplete = () => {
						database.close();
						resolve({
							notes: notes.result as StoredWhiteboardState['notes'],
							attachments: attachments.result as StoredWhiteboardState['attachments'],
							whiteboards: whiteboards.result as StoredWhiteboardState['whiteboards']
						});
					};
					transaction.onerror = () => {
						database.close();
						reject(transaction.error ?? new Error('Could not read whiteboard state'));
					};
				};
			})
	);
}

async function drawStroke(page: Page) {
	const box = await page.locator('.qd-root').boundingBox();
	if (!box) throw new Error('Whiteboard canvas is not visible');
	await page.mouse.move(box.x + 180, box.y + 160);
	await page.mouse.down();
	await page.mouse.move(box.x + 340, box.y + 230, { steps: 8 });
	await page.mouse.up();
	await page.waitForTimeout(700);
}

test('create, edit and reopen a Whiteboard from the slash command', async ({ page }) => {
	await page.goto('/notes/getting-started');
	const editor = page.locator('.cm-content');
	await editor.click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('\n/whiteboard');

	const option = page.locator('.cm-tooltip-autocomplete').getByText('Whiteboard (experimental)');
	await expect(option).toBeVisible();
	await option.click();

	const dialog = page.getByRole('dialog', { name: 'Whiteboard', exact: true });
	await expect(dialog).toBeVisible();
	await expect(page.locator('.qd-root')).toBeVisible();
	await drawStroke(page);

	await page.getByRole('button', { name: 'Close whiteboard' }).click();
	await expect(dialog).toHaveCount(0);
	await page.waitForTimeout(700);

	const first = await readWhiteboardState(page);
	const firstBoard = first.attachments.find(
		(attachment) => attachment.filename === 'whiteboard.png'
	);
	expect(first.whiteboards).toHaveLength(1);
	expect(firstBoard).toBeDefined();
	expect(first.whiteboards[0]?.provider).toBe('quickdraw');
	expect(first.whiteboards[0]?.source).toBeTruthy();

	const boardId = firstBoard!.id;
	const expectedPath = `attachments/${boardId}/whiteboard.png`;
	expect(first.notes.some((note) => note.markdown.includes(expectedPath))).toBe(true);
	expect(first.notes.some((note) => /(^|\s)\/whiteboard\b/.test(note.markdown))).toBe(false);

	await page.reload();
	const preview = page.locator('.cm-content .attachment-image img[title="Edit whiteboard"]');
	await expect(preview).toHaveAttribute('src', /^blob:/);
	await preview.click();

	await expect(dialog).toBeVisible();
	await expect(page.locator('.qd-root')).toBeVisible();
	await drawStroke(page);
	await page.getByRole('button', { name: 'Close whiteboard' }).click();
	await expect(dialog).toHaveCount(0);
	await page.waitForTimeout(700);

	const second = await readWhiteboardState(page);
	const secondBoard = second.attachments.find((attachment) => attachment.id === boardId);
	expect(
		second.attachments.filter((attachment) => attachment.filename === 'whiteboard.png')
	).toHaveLength(1);
	expect(secondBoard?.hash).not.toBe(firstBoard?.hash);
	expect(second.notes.filter((note) => note.markdown.includes(expectedPath))).toHaveLength(1);

	await page.goto('/attachments');
	await page.locator(`[data-attachment-id="${boardId}"]`).click();
	await page.getByRole('button', { name: 'Edit whiteboard' }).click();
	await expect(dialog).toBeVisible();
	await expect(page.locator('.qd-root')).toBeVisible();
	await page.getByRole('button', { name: 'Close whiteboard' }).click();
	await expect(dialog).toHaveCount(0);
});
