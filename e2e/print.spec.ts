import { expect, test } from '@playwright/test';

function todayISO() {
	const date = new Date();
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

test('a Page Note prints only its content', async ({ page }) => {
	await page.addInitScript(() => {
		window.print = () => {
			const root = document.documentElement;
			root.dataset.printed = String(Number(root.dataset.printed ?? '0') + 1);
		};
	});

	await page.goto('/notes/welcome-to-my-notes');
	await page.getByRole('button', { name: 'Print note' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-printed', '1');

	await page.emulateMedia({ media: 'print' });
	await expect(page.locator('.app-sidebar')).toBeHidden();
	await expect(page.locator('.app-mobile-header')).toBeHidden();
	await expect(page.getByRole('button', { name: 'Print note' })).toBeHidden();
	await expect(page.locator('.cm-content')).toBeVisible();
});

test('a Journal entry prints only the chosen day', async ({ page }) => {
	const today = todayISO();

	await page.addInitScript(() => {
		window.print = () => {
			const root = document.documentElement;
			root.dataset.printedJournal = document.body.classList.contains('printing-journal')
				? 'true'
				: 'false';
			root.dataset.printedTargets = String(document.querySelectorAll('.print-journal-day').length);
		};
	});

	await page.goto(`/journal/${today}`);
	const editor = page.locator('.cm-content');
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.insertText('A day worth printing');
	await page.waitForTimeout(900);

	await page
		.locator(`#journal-day-${today}`)
		.getByRole('button', { name: 'Print journal entry' })
		.click();

	await expect(page.locator('html')).toHaveAttribute('data-printed-journal', 'true');
	await expect(page.locator('html')).toHaveAttribute('data-printed-targets', '1');

	await page.evaluate((date) => {
		document.body.classList.add('printing-journal');
		document.getElementById(`journal-day-${date}`)?.classList.add('print-journal-day');
	}, today);
	await page.emulateMedia({ media: 'print' });

	await expect(page.locator(`#journal-day-${today}`)).toBeVisible();
	const visibleDays = await page
		.locator('.journal-day')
		.evaluateAll((days) => days.filter((day) => getComputedStyle(day).display !== 'none').length);
	expect(visibleDays).toBe(1);
});
