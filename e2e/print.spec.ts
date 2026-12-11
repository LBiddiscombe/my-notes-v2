import { expect, test } from '@playwright/test';

function todayISO() {
	const date = new Date();
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

test('a Page Note prints its full content including images and Mermaid', async ({ page }) => {
	await page.addInitScript(() => {
		window.print = () => {
			const root = document.documentElement;
			const documentRoot = document.querySelector('.print-document');
			root.dataset.printed = String(Number(root.dataset.printed ?? '0') + 1);
			root.dataset.printedImages = String(
				documentRoot?.querySelectorAll('img[src^="blob:"]').length ?? 0
			);
			root.dataset.printedMermaid = String(
				documentRoot?.querySelectorAll('.mermaid-preview svg').length ?? 0
			);
		};
	});

	await page.goto('/notes/kitchen-sink');
	await page.getByRole('button', { name: 'Print note' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-printed', '1');
	await expect(page.locator('html')).toHaveAttribute('data-printed-images', /[1-9]/);
	await expect(page.locator('html')).toHaveAttribute('data-printed-mermaid', /[1-9]/);

	await page.emulateMedia({ media: 'print' });
	await expect(page.locator('.app-sidebar')).toBeHidden();
	await expect(page.locator('.app-mobile-header')).toBeHidden();
	await expect(page.getByRole('button', { name: 'Print note' })).toBeHidden();
	await expect(page.locator('.print-document')).toBeVisible();
	await expect(page.locator('.note-editor-live')).toBeHidden();
	await expect(page.locator('.print-document img').first()).toHaveAttribute('src', /^blob:/);
	await expect(page.locator('.print-document .mermaid-preview svg').first()).toBeVisible();
});

test('Mermaid diagrams print on white in the dark theme', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'dark' });

	await page.addInitScript(() => {
		window.print = () => {
			const svg = document.querySelector('.print-document .mermaid-preview svg');
			const markup = svg?.innerHTML ?? '';
			document.documentElement.dataset.printedMermaidFill = markup.includes('#eee')
				? 'light'
				: 'dark';
		};
	});

	await page.goto('/notes/kitchen-sink');
	await page.getByRole('button', { name: 'Print note' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-printed-mermaid-fill', 'light');
});

test('a Journal entry prints only the chosen day', async ({ page }) => {
	const today = todayISO();

	await page.addInitScript(() => {
		window.print = () => {
			const root = document.documentElement;
			const documentRoot = document.querySelector('.print-document');
			root.dataset.printedJournal = document.body.classList.contains('printing-journal')
				? 'true'
				: 'false';
			root.dataset.printedTargets = String(document.querySelectorAll('.print-journal-day').length);
			root.dataset.printedMermaid = String(
				documentRoot?.querySelectorAll('.mermaid-preview svg').length ?? 0
			);
		};
	});

	await page.goto(`/journal/${today}`);
	const editor = page.locator('.cm-content');
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.insertText(
		['A day worth printing', '', '```mermaid', 'flowchart LR', '  A --> B', '```'].join('\n')
	);
	await page.waitForTimeout(900);

	await page
		.locator(`#journal-day-${today}`)
		.getByRole('button', { name: 'Print journal entry' })
		.click();

	await expect(page.locator('html')).toHaveAttribute('data-printed-journal', 'true', {
		timeout: 10_000
	});
	await expect(page.locator('html')).toHaveAttribute('data-printed-targets', '1');
	await expect(page.locator('html')).toHaveAttribute('data-printed-mermaid', /[1-9]/);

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
