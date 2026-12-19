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

const longToken = 'dkemkmkkdddekmdkem'.repeat(8);
const today = todayISO();
const taskMarkdown = `- [x] ${longToken} @due(${today}) @completed(${today})\n\nother`;

test('long unbroken task text wraps beside the checkbox in the editor', async ({ page }) => {
	await page.setViewportSize({ width: 900, height: 1000 });
	await page.goto('/journal');
	const editor = page.locator('.cm-content');
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.insertText(taskMarkdown);
	await page.waitForTimeout(300);
	await page.locator('.cm-line').filter({ hasText: 'other' }).click();

	const line = page.locator('.cm-line').first();
	const info = await line.evaluate((element) => {
		const input = element.querySelector('input');
		const token = element.querySelector('.cm-break-token');
		if (!input || !token) return null;
		const tokenRange = document.createRange();
		tokenRange.selectNodeContents(token);
		const firstTokenRect = [...tokenRange.getClientRects()].find((rect) => rect.width > 2);
		const chips = [...element.querySelectorAll('.md-task-date')].map((chip) => {
			const chipRect = chip.getBoundingClientRect();
			const textRange = document.createRange();
			textRange.selectNodeContents(chip);
			const textRect = textRange.getBoundingClientRect();
			return {
				x: chipRect.x,
				right: chipRect.right,
				textX: textRect.x,
				textRight: textRect.right
			};
		});
		const inputRect = input.getBoundingClientRect();
		return {
			inputY: inputRect.y,
			inputCenter: inputRect.y + inputRect.height / 2,
			tokenY: firstTokenRect?.y ?? 0,
			tokenCenter: firstTokenRect ? firstTokenRect.y + firstTokenRect.height / 2 : 0,
			chips
		};
	});

	expect(info).not.toBeNull();
	expect(Math.abs(info!.tokenY - info!.inputY)).toBeLessThan(14);
	expect(Math.abs(info!.tokenCenter - info!.inputCenter)).toBeLessThanOrEqual(1);
	expect(info!.chips).toHaveLength(2);
	for (const chip of info!.chips) {
		expect(chip.textX).toBeGreaterThanOrEqual(chip.x);
		expect(chip.textRight).toBeLessThanOrEqual(chip.right + 1);
	}
});

test('long unbroken task text wraps beside the checkbox in the read-only render', async ({
	page
}) => {
	const yesterday = shiftDate(today, -1);
	await page.setViewportSize({ width: 900, height: 1000 });
	await page.goto('/journal');
	await expect(page.locator('.journal-day').first()).toBeVisible();
	await seedJournalNote(page, yesterday, taskMarkdown);
	await page.goto('/journal');

	const row = page.locator(`#journal-day-${yesterday} .markdown-body li`).first();
	await expect(row).toContainText('dkemkmkkdddekm');
	const info = await row.evaluate((element) => {
		const input = element.querySelector('input');
		const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
		let node = walker.nextNode();
		while (node && !(node.textContent ?? '').includes('dkemkmkkdddekm')) {
			node = walker.nextNode();
		}
		if (!input || !node) return null;
		const range = document.createRange();
		range.selectNodeContents(node);
		const firstRect = [...range.getClientRects()].find((rect) => rect.width > 2);
		const chips = [...element.querySelectorAll('.md-task-date')].map((chip) => {
			const chipRect = chip.getBoundingClientRect();
			const textRange = document.createRange();
			textRange.selectNodeContents(chip);
			const textRect = textRange.getBoundingClientRect();
			return {
				width: chipRect.width,
				x: chipRect.x,
				right: chipRect.right,
				textX: textRect.x,
				textRight: textRect.right
			};
		});
		const inputRect = input.getBoundingClientRect();
		return {
			inputX: inputRect.x,
			inputY: inputRect.y,
			inputCenter: inputRect.y + inputRect.height / 2,
			textX: firstRect?.x ?? 0,
			textY: firstRect?.y ?? 0,
			textCenter: firstRect ? firstRect.y + firstRect.height / 2 : 0,
			chips
		};
	});

	expect(info).not.toBeNull();
	expect(Math.abs(info!.textY - info!.inputY)).toBeLessThan(14);
	expect(Math.abs(info!.textCenter - info!.inputCenter)).toBeLessThanOrEqual(1);
	expect(info!.textX).toBeGreaterThan(info!.inputX + 20);
	expect(info!.chips).toHaveLength(2);
	for (const chip of info!.chips) {
		expect(chip.width).toBeLessThan(200);
		expect(chip.textX).toBeGreaterThanOrEqual(chip.x);
		expect(chip.textRight).toBeLessThanOrEqual(chip.right + 1);
	}
});
