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

const png = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lp3JXwAAAABJRU5ErkJggg==',
	'base64'
);

test('attachments upload into the journal, render previews and can be resized', async ({
	page
}) => {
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

	const handle = day.locator('.attachment-resize');
	await handle.hover();
	const box = await handle.boundingBox();
	expect(box).toBeTruthy();

	await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
	await page.mouse.down();
	await page.mouse.move(box!.x + box!.width / 2 + 80, box!.y + box!.height / 2 + 30);
	await page.mouse.up();

	await expect(day.locator('.attachment-image img')).toHaveAttribute('width', /\d+/);
	const width = await day.locator('.attachment-image img').getAttribute('width');

	await page.reload();
	await page.waitForTimeout(500);
	await expect(page.locator(`#journal-day-${yesterday} .attachment-image img`)).toHaveAttribute(
		'width',
		width ?? ''
	);
});

test('image resizing persists in the page note editor', async ({ page }) => {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.locator('#note-title').fill('Resize Image');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page.locator('.cm-content')).toBeVisible();

	await page.locator('input[type="file"]').first().setInputFiles({
		name: 'editor.png',
		mimeType: 'image/png',
		buffer: png
	});
	await page.waitForTimeout(900);
	await page.keyboard.press('ControlOrMeta+Home');
	const image = page.locator('.cm-renderBlock img').first();
	await expect(image).toBeVisible();

	const handle = page.locator('.attachment-resize').first();
	await handle.hover();
	const box = await handle.boundingBox();
	expect(box).toBeTruthy();

	await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
	await page.mouse.down();
	await page.mouse.move(box!.x + box!.width / 2 + 70, box!.y + box!.height / 2);
	await page.mouse.up();

	await expect(image).toHaveAttribute('width', /\d+/);
	const width = await image.getAttribute('width');
	await page.waitForTimeout(900);

	await page.reload();
	await page.waitForTimeout(500);
	await page.locator('.cm-content').click({ position: { x: 10, y: 10 } });
	await expect(page.locator('.cm-renderBlock img').first()).toHaveAttribute('width', width ?? '');
});
