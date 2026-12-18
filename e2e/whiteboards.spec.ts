import { expect, test, type Page } from '@playwright/test';

interface StoredWhiteboardState {
	notes: Array<{ markdown: string }>;
	attachments: Array<{ id: string; filename: string; hash: string; mime: string }>;
	whiteboards: Array<{
		attachmentId: string;
		source: {
			version?: number;
			elements?: Array<{
				type?: string;
				text?: string;
				x?: number;
				y?: number;
				w?: number;
				h?: number;
				textAlign?: string;
				verticalAlign?: string;
			}>;
			connections?: unknown[];
		};
	}>;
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

async function drawNote(page: Page, text: string) {
	await page.getByRole('button', { name: 'Sticky note' }).click();
	const box = await page.locator('[role="dialog"] canvas').boundingBox();
	if (!box) throw new Error('Whiteboard canvas is not visible');
	await page.mouse.move(box.x + 180, box.y + 160);
	await page.mouse.down();
	await page.mouse.move(box.x + 340, box.y + 230, { steps: 8 });
	await page.mouse.up();
	await page.keyboard.type(text);
	await page.keyboard.press('Escape');
	await page.waitForTimeout(700);
}

test('create, edit and reopen a Whiteboard from the slash command', async ({ page }) => {
	await page.goto('/notes/getting-started');
	const editor = page.locator('.cm-content');
	await editor.click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('\n/whiteboard');

	const option = page.locator('.cm-tooltip-autocomplete').getByText('Whiteboard', { exact: true });
	await expect(option).toBeVisible();
	await option.click();

	const dialog = page.getByRole('dialog', { name: 'Whiteboard', exact: true });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('heading', { name: 'Whiteboard - Getting Started' })).toBeVisible();
	await expect(dialog.locator('canvas')).toBeVisible();

	await dialog.getByRole('button', { name: 'Help' }).click();
	await expect(dialog.getByText('Pan view')).toBeVisible();
	await expect(dialog).toBeVisible();
	await dialog.getByRole('button', { name: 'Help' }).click();

	await drawNote(page, 'First idea');
	await expect(dialog).toBeVisible();

	await page.getByRole('button', { name: 'Close whiteboard' }).click();
	await expect(dialog).toHaveCount(0);
	await page.waitForTimeout(700);

	const first = await readWhiteboardState(page);
	const firstBoard = first.attachments.find(
		(attachment) => attachment.filename === 'whiteboard.png'
	);
	expect(first.whiteboards).toHaveLength(1);
	expect(firstBoard).toBeDefined();
	expect(first.whiteboards[0]?.source.version).toBe(2);
	expect(first.whiteboards[0]?.source.elements?.map((element) => element.text)).toContain(
		'First idea'
	);

	const boardId = firstBoard!.id;
	const expectedPath = `attachments/${boardId}/whiteboard.png`;
	expect(first.notes.some((note) => note.markdown.includes(expectedPath))).toBe(true);
	expect(first.notes.some((note) => /(^|\s)\/whiteboard\b/.test(note.markdown))).toBe(false);

	await page.reload();
	const preview = page.locator('.cm-content .attachment-image img[title="Edit whiteboard"]');
	await expect(preview).toHaveAttribute('src', /^blob:/);
	await preview.click();

	await expect(dialog).toBeVisible();
	await expect(dialog.locator('canvas')).toBeVisible();
	await drawNote(page, 'Second idea');
	await page.getByRole('button', { name: 'Close whiteboard' }).click();
	await expect(dialog).toHaveCount(0);
	await page.waitForTimeout(700);

	const second = await readWhiteboardState(page);
	const secondBoard = second.attachments.find((attachment) => attachment.id === boardId);
	expect(
		second.attachments.filter((attachment) => attachment.filename === 'whiteboard.png')
	).toHaveLength(1);
	expect(secondBoard?.hash).not.toBe(firstBoard?.hash);
	expect(second.whiteboards[0]?.source.elements?.length).toBe(
		(first.whiteboards[0]?.source.elements?.length ?? 0) + 1
	);
	expect(second.notes.filter((note) => note.markdown.includes(expectedPath))).toHaveLength(1);

	await page.goto('/attachments');
	await page.locator(`[data-attachment-id="${boardId}"]`).click();
	await page.getByRole('button', { name: 'Edit whiteboard' }).click();
	await expect(dialog).toBeVisible();
	await expect(dialog.locator('canvas')).toBeVisible();
	await page.getByRole('button', { name: 'Close whiteboard' }).click();
	await expect(dialog).toHaveCount(0);
});

test('snaps shapes to the grid and Alt disables snapping', async ({ page }) => {
	await page.goto('/notes/getting-started');
	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('\n/whiteboard');
	await page.locator('.cm-tooltip-autocomplete').getByText('Whiteboard', { exact: true }).click();

	const dialog = page.getByRole('dialog', { name: 'Whiteboard', exact: true });
	await expect(dialog).toBeVisible();
	const box = await dialog.locator('canvas').boundingBox();
	if (!box) throw new Error('Whiteboard canvas is not visible');

	await dialog.getByRole('button', { name: 'Rectangle', exact: true }).click();
	await page.mouse.move(box.x + 213, box.y + 167);
	await page.mouse.down();
	await page.mouse.move(box.x + 367, box.y + 253, { steps: 6 });
	await page.mouse.up();

	await dialog.getByRole('button', { name: 'Rectangle', exact: true }).click();
	await page.keyboard.down('Alt');
	await page.mouse.move(box.x + 431, box.y + 311);
	await page.mouse.down();
	await page.mouse.move(box.x + 579, box.y + 397, { steps: 6 });
	await page.mouse.up();
	await page.keyboard.up('Alt');

	await dialog.getByRole('button', { name: 'Help' }).click();
	await expect(dialog.getByText('Move / resize without grid snap')).toBeVisible();

	await page.getByRole('button', { name: 'Close whiteboard' }).click();
	await expect(dialog).toHaveCount(0);
	await page.waitForTimeout(700);

	const state = await readWhiteboardState(page);
	const rects = (state.whiteboards[0]?.source.elements ?? []).filter(
		(element) => element.type === 'rect'
	);
	expect(rects).toHaveLength(2);
	const [snapped, free] = rects;
	const isGridAligned = (element: (typeof rects)[number] | undefined) =>
		[element?.x, element?.y, element?.w, element?.h].every(
			(value) => value !== undefined && value % 20 === 0
		);
	expect(isGridAligned(snapped)).toBe(true);
	expect(isGridAligned(free)).toBe(false);
});

test('the text tool adds editable text to the Whiteboard', async ({ page }) => {
	await page.goto('/notes/getting-started');
	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('\n/whiteboard');
	await page.locator('.cm-tooltip-autocomplete').getByText('Whiteboard', { exact: true }).click();

	const dialog = page.getByRole('dialog', { name: 'Whiteboard', exact: true });
	await expect(dialog).toBeVisible();
	const box = await dialog.locator('canvas').boundingBox();
	if (!box) throw new Error('Whiteboard canvas is not visible');

	await dialog.getByRole('button', { name: 'Text', exact: true }).click();
	await page.mouse.click(box.x + 250, box.y + 200);
	const textEditor = dialog.locator('textarea');
	await expect(textEditor).toBeVisible();
	await expect(textEditor).toBeFocused();
	await page.keyboard.type('Hello board');
	await page.keyboard.press('Escape');
	await expect(dialog.getByRole('button', { name: 'Select', exact: true })).toHaveAttribute(
		'aria-pressed',
		'true'
	);

	await page.getByRole('button', { name: 'Close whiteboard' }).click();
	await expect(dialog).toHaveCount(0);
	await page.waitForTimeout(700);

	const state = await readWhiteboardState(page);
	expect(state.whiteboards).toHaveLength(1);
	expect(state.whiteboards[0]?.source.elements).toEqual(
		expect.arrayContaining([expect.objectContaining({ type: 'text', text: 'Hello board' })])
	);
});

test('reorders layers and aligns text from the selection toolbar flyouts', async ({ page }) => {
	await page.goto('/notes/getting-started');
	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('\n/whiteboard');
	await page.locator('.cm-tooltip-autocomplete').getByText('Whiteboard', { exact: true }).click();

	const dialog = page.getByRole('dialog', { name: 'Whiteboard', exact: true });
	await expect(dialog).toBeVisible();
	const box = await dialog.locator('canvas').boundingBox();
	if (!box) throw new Error('Whiteboard canvas is not visible');

	const drawRect = async (fromX: number, fromY: number, toX: number, toY: number) => {
		await dialog.getByRole('button', { name: 'Rectangle', exact: true }).click();
		await page.mouse.move(box.x + fromX, box.y + fromY);
		await page.mouse.down();
		await page.mouse.move(box.x + toX, box.y + toY, { steps: 6 });
		await page.mouse.up();
	};
	await drawRect(200, 150, 360, 250);
	await drawRect(260, 180, 420, 280);
	// Selecting the top rectangle reveals the selection toolbar.
	await page.mouse.click(box.x + 300, box.y + 210);

	await dialog.getByRole('button', { name: 'Text alignment', exact: true }).click();
	const alignFlyout = dialog.getByRole('group', { name: 'Text alignment' });
	await expect(alignFlyout).toBeVisible();
	await alignFlyout.getByRole('button', { name: 'Align left' }).click();
	await alignFlyout.getByRole('button', { name: 'Align top' }).click();
	await expect(alignFlyout.getByRole('button', { name: 'Align left' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await expect(alignFlyout.getByRole('button', { name: 'Align top' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);

	await dialog.getByRole('button', { name: 'Layer', exact: true }).click();
	const layerFlyout = dialog.getByRole('group', { name: 'Layer' });
	await expect(layerFlyout).toBeVisible();
	await expect(alignFlyout).toHaveCount(0);
	await layerFlyout.getByRole('button', { name: 'Send to back' }).click();
	await expect(layerFlyout.getByRole('button', { name: 'Send to back' })).toBeDisabled();
	await expect(layerFlyout).toBeVisible();

	await page.getByRole('button', { name: 'Close whiteboard' }).click();
	await expect(dialog).toHaveCount(0);
	await page.waitForTimeout(700);

	const state = await readWhiteboardState(page);
	const elements = state.whiteboards[0]?.source.elements ?? [];
	expect(elements).toHaveLength(2);
	expect(elements[0]).toMatchObject({ textAlign: 'left', verticalAlign: 'top' });
	expect(elements[0].x).toBeGreaterThan(elements[1].x ?? 0);
	expect(elements[1]).toMatchObject({ textAlign: 'center', verticalAlign: 'middle' });
});

test('holding the modifier key peeks at Whiteboard shortcuts and releasing hides them', async ({
	page
}) => {
	await page.goto('/notes/getting-started');
	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('\n/whiteboard');
	await page.locator('.cm-tooltip-autocomplete').getByText('Whiteboard', { exact: true }).click();

	const whiteboardDialog = page.getByRole('dialog', { name: 'Whiteboard', exact: true });
	await expect(whiteboardDialog).toBeVisible();
	const shortcuts = whiteboardDialog.getByRole('dialog', { name: 'Keyboard shortcuts' });
	const modifier = await page.evaluate(() =>
		/mac/i.test(navigator.platform) ? 'Meta' : 'Control'
	);

	await page.keyboard.down(modifier);
	await page.waitForTimeout(300);
	await expect(shortcuts).toHaveCount(0);

	await page.waitForTimeout(500);
	await expect(shortcuts).toBeVisible();
	await expect(shortcuts.getByText('Pan view')).toBeVisible();

	await page.keyboard.up(modifier);
	await expect(shortcuts).toHaveCount(0);
});

test('clearing an existing Whiteboard removes its link from the note', async ({ page }) => {
	await page.goto('/notes/getting-started');
	const editor = page.locator('.cm-content');
	await editor.click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('\n/whiteboard');
	await page.locator('.cm-tooltip-autocomplete').getByText('Whiteboard', { exact: true }).click();

	const dialog = page.getByRole('dialog', { name: 'Whiteboard', exact: true });
	await expect(dialog).toBeVisible();
	await drawNote(page, 'Temporary idea');
	await page.getByRole('button', { name: 'Close whiteboard' }).click();
	await expect(dialog).toHaveCount(0);
	await page.waitForTimeout(700);

	const before = await readWhiteboardState(page);
	const board = before.attachments.find((attachment) => attachment.filename === 'whiteboard.png');
	expect(board).toBeDefined();
	const expectedPath = `attachments/${board!.id}/whiteboard.png`;
	expect(before.notes.some((note) => note.markdown.includes(expectedPath))).toBe(true);

	await page.reload();
	await page.locator('.cm-content .attachment-image img[title="Edit whiteboard"]').click();
	await expect(dialog).toBeVisible();
	page.once('dialog', (confirm) => void confirm.accept());
	await dialog.getByRole('button', { name: 'Clear board' }).click();
	await page.getByRole('button', { name: 'Close whiteboard' }).click();
	await expect(dialog).toHaveCount(0);
	await page.waitForTimeout(700);

	const after = await readWhiteboardState(page);
	expect(after.whiteboards).toHaveLength(0);
	expect(after.notes.some((note) => note.markdown.includes(expectedPath))).toBe(false);
});
