import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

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

async function figureMetrics(figure: Locator) {
	return figure.evaluate((element) => {
		const style = getComputedStyle(element);
		const rect = element.getBoundingClientRect();
		return {
			height: rect.height,
			width: rect.width,
			borderTopWidth: style.borderTopWidth,
			borderBottomWidth: style.borderBottomWidth,
			paddingTop: style.paddingTop,
			paddingBottom: style.paddingBottom
		};
	});
}

test('mermaid blocks render in read-only journal previews', async ({ page }) => {
	const today = todayISO();
	const yesterday = shiftDate(today, -1);

	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toHaveCount(1);

	await page.locator(`#journal-day-${yesterday} header button`).first().click();
	await page.locator(`#journal-day-${yesterday} .cm-content`).click();
	await page.keyboard.type('```mermaid\ngraph LR\nA --> B\n```');
	await page.waitForTimeout(900);

	await page.locator(`#journal-day-${today} header button`).first().click();
	await expect(page.locator(`#journal-day-${yesterday} .mermaid-preview svg`)).toBeVisible({
		timeout: 10_000
	});
});

test('mermaid diagrams recolour with the theme', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'dark' });

	const today = todayISO();
	const yesterday = shiftDate(today, -1);

	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toHaveCount(1);

	await page.locator(`#journal-day-${yesterday} header button`).first().click();
	await page.locator(`#journal-day-${yesterday} .cm-content`).click();
	await page.keyboard.type('```mermaid\ngraph LR\nA --> B\n```');
	await page.locator(`#journal-day-${today} header button`).first().click();

	const svg = page.locator(`#journal-day-${yesterday} .mermaid-preview svg`);
	await expect(svg).toBeVisible({ timeout: 10_000 });

	// Dark nodes and light arrows instead of the paper palette.
	const markup = () => svg.evaluate((element) => element.innerHTML);
	await expect.poll(markup).toContain('#292524');
	await expect.poll(markup).toContain('#a8a29e');

	await page.evaluate(() => {
		document.documentElement.dataset.theme = 'light';
	});

	await expect.poll(markup).toContain('#eee');
	await expect.poll(markup).toContain('#666');
});

test('mermaid figures share one band in the editor and read-only render', async ({ page }) => {
	const today = todayISO();
	const yesterday = shiftDate(today, -1);

	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toHaveCount(1);

	await page.locator(`#journal-day-${yesterday} header button`).first().click();
	await page.locator(`#journal-day-${yesterday} .cm-content`).click();
	await page.keyboard.insertText(
		['Before', '', '```mermaid', 'graph LR', 'A --> B', '```', '', 'After'].join('\n')
	);
	// Move the caret out of the fence so the editor renders the widget.
	await page.locator(`#journal-day-${yesterday} .cm-line`).first().click();

	const editorFigure = page.locator(`#journal-day-${yesterday} .cm-mermaid`);
	await expect(editorFigure.locator('svg')).toBeVisible({ timeout: 10_000 });
	const editorMetrics = await figureMetrics(editorFigure);

	await page.locator(`#journal-day-${today} header button`).first().click();
	const previewFigure = page.locator(`#journal-day-${yesterday} .mermaid-preview`);
	await expect(previewFigure.locator('svg')).toBeVisible({ timeout: 10_000 });
	const previewMetrics = await figureMetrics(previewFigure);

	expect(editorMetrics).toEqual(previewMetrics);
	expect(editorMetrics.borderTopWidth).toBe('1px');
	expect(editorMetrics.borderBottomWidth).toBe('1px');
	expect(editorMetrics.paddingTop).toBe('8px');
	expect(editorMetrics.paddingBottom).toBe('8px');
});
