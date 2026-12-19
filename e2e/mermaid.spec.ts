import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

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

async function openMermaidPreview(page: Page, markdown: string, codeLineText: string) {
	await page.goto('/journal');
	const editor = page.locator('.cm-content').first();
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.insertText(markdown);
	const codeLine = page.locator('.cm-line', { hasText: codeLineText });
	if ((await codeLine.count()) > 0) await codeLine.click();
	else await page.locator('.cm-mermaid').click();

	const panel = page.getByRole('region', { name: 'Mermaid preview' });
	await expect(panel).toBeVisible();
	return { editor, panel };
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

test('mermaid figures share one plain block in the editor and read-only render', async ({
	page
}) => {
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
	expect(editorMetrics.borderTopWidth).toBe('0px');
	expect(editorMetrics.borderBottomWidth).toBe('0px');
	expect(editorMetrics.paddingTop).toBe('0px');
	expect(editorMetrics.paddingBottom).toBe('0px');
});

test('mermaid size and alignment pill updates the fence and applies in read-only views', async ({
	page
}) => {
	const today = todayISO();
	const yesterday = shiftDate(today, -1);

	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toHaveCount(1);

	await page.locator(`#journal-day-${yesterday} header button`).first().click();
	await page.locator(`#journal-day-${yesterday} .cm-content`).click();
	await page.keyboard.insertText(
		['Before', '', '```mermaid', 'graph LR', 'A --> B', '```', '', 'After'].join('\n')
	);
	await page.locator(`#journal-day-${yesterday} .cm-line`).first().click();

	const editorFigure = page.locator(`#journal-day-${yesterday} .cm-mermaid`);
	const editorSvg = editorFigure.locator('svg');
	await expect(editorSvg).toBeVisible({ timeout: 10_000 });

	const diagram = editorFigure.locator('.mermaid-diagram');
	await diagram.hover();
	const pill = editorFigure.locator('.attachment-pill');
	await expect(pill).toHaveAttribute('aria-label', 'Diagram presentation');
	await expect
		.poll(() => pill.evaluate((element) => Number(getComputedStyle(element).opacity)))
		.toBeGreaterThan(0.9);

	await pill.getByRole('button', { name: '25% width' }).click();
	await expect(editorFigure).toHaveAttribute('data-width', '25');
	await expect(editorFigure.locator('svg')).toBeVisible({ timeout: 10_000 });

	await diagram.hover();
	await pill.getByRole('button', { name: 'Align diagram right' }).click();
	await expect(editorFigure).toHaveAttribute('data-align', 'right');
	await expect(editorFigure.locator('svg')).toBeVisible({ timeout: 10_000 });

	const editorBox = await editorFigure.boundingBox();
	const diagramBox = await diagram.boundingBox();
	expect(editorBox).not.toBeNull();
	expect(diagramBox).not.toBeNull();
	if (!editorBox || !diagramBox) return;
	expect(diagramBox.width / editorBox.width).toBeCloseTo(0.25, 1);
	expect(Math.abs(diagramBox.x + diagramBox.width - (editorBox.x + editorBox.width))).toBeLessThan(
		2
	);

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
		return notes.find((note) => note.markdown.includes('graph LR'))?.markdown ?? '';
	});
	expect(saved).toContain('```mermaid {w=25 a=right}');

	await page.locator(`#journal-day-${today} header button`).first().click();
	const previewFigure = page.locator(`#journal-day-${yesterday} .mermaid-preview`);
	await expect(previewFigure).toHaveAttribute('data-width', '25');
	await expect(previewFigure).toHaveAttribute('data-align', 'right');
	await expect(previewFigure.locator('svg')).toBeVisible({ timeout: 10_000 });
	await expect(previewFigure.locator('.attachment-pill')).toHaveCount(0);

	const previewBox = await previewFigure.boundingBox();
	const previewDiagramBox = await previewFigure.locator('.mermaid-diagram').boundingBox();
	expect(previewBox).not.toBeNull();
	expect(previewDiagramBox).not.toBeNull();
	if (!previewBox || !previewDiagramBox) return;
	expect(previewDiagramBox.width / previewBox.width).toBeCloseTo(0.25, 1);
	expect(
		Math.abs(previewDiagramBox.x + previewDiagramBox.width - (previewBox.x + previewBox.width))
	).toBeLessThan(2);
});

test('mermaid authoring preview follows the fence and keeps editor focus', async ({ page }) => {
	const markdown = ['Before', '', '```mermaid', 'graph LR', 'A --> B', '```', '', 'After'].join(
		'\n'
	);
	const { editor, panel } = await openMermaidPreview(page, markdown, 'A --> B');

	const svg = panel.locator('svg');
	await expect(svg).toBeVisible({ timeout: 10_000 });
	const viewport = panel.locator('div').first();
	expect(
		await viewport.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)
	).toBe(true);

	// Interacting with the preview must not blur the editor or leave raw source.
	await panel.click({ position: { x: 40, y: 40 } });
	await expect(editor).toBeFocused();
	await expect(panel).toBeVisible();
	await expect(panel.locator('svg')).toBeVisible();

	// Leaving the fence hides the panel and brings back the inline diagram.
	await page.locator('.cm-line', { hasText: 'Before' }).click();
	await expect(panel).toBeHidden();
	await expect(page.locator('.cm-mermaid svg')).toBeVisible({ timeout: 10_000 });

	// Re-entering the fence shows it again, and blurring the editor hides it.
	await page.locator('.cm-mermaid').click();
	await expect(panel).toBeVisible();
	await expect(panel.locator('svg')).toBeVisible({ timeout: 10_000 });
	await editor.evaluate((element) => (element as HTMLElement).blur());
	await expect(panel).toBeHidden();
});

test('mermaid authoring preview keeps the last valid diagram and flags invalid syntax', async ({
	page
}) => {
	const markdown = ['```mermaid', 'graph LR', 'A --> B', '```'].join('\n');
	const { panel } = await openMermaidPreview(page, markdown, 'A --> B');

	const svg = panel.locator('svg');
	await expect(svg).toBeVisible({ timeout: 10_000 });
	const initialMarkup = await svg.evaluate((element) => element.innerHTML);

	// Complete the line with invalid Mermaid; the preview keeps the last valid SVG.
	await page.keyboard.press('End');
	await page.keyboard.press('Enter');
	await page.keyboard.type('C -->');

	const badge = panel.getByRole('img', { name: /Invalid Mermaid syntax/ });
	await expect(badge).toBeVisible({ timeout: 5_000 });
	await expect(svg).toBeVisible();
	expect(await svg.evaluate((element) => element.innerHTML)).toBe(initialMarkup);

	// Finishing the edge parses again, clears the badge and updates the diagram.
	await page.keyboard.type(' D');
	await expect.poll(() => svg.textContent(), { timeout: 5_000 }).toContain('D');
	await expect(badge).toBeHidden();
});

test('mermaid authoring preview shows a stable placeholder for initially invalid syntax', async ({
	page
}) => {
	const markdown = ['```mermaid', 'graph LR', 'A -->', '```'].join('\n');
	const { panel } = await openMermaidPreview(page, markdown, 'A -->');

	await expect(panel.getByText('Waiting for valid syntax…')).toBeVisible();
	await expect(panel.getByRole('img', { name: /Invalid Mermaid syntax/ })).toBeVisible({
		timeout: 5_000
	});
	await expect(panel.locator('svg')).toHaveCount(0);
});

test('mermaid authoring preview scales down and scrolls tall diagrams at the width floor', async ({
	page
}) => {
	const chain = Array.from(
		{ length: 20 },
		(_, index) =>
			`N${index}["Step number ${index} with a long label"] --> N${index + 1}["Step number ${index + 1} with a long label"]`
	).join('\n');
	const markdown = ['```mermaid', 'graph TD', chain, '```'].join('\n');
	const { panel } = await openMermaidPreview(page, markdown, 'N0[');

	const svg = panel.locator('svg');
	await expect(svg).toBeVisible({ timeout: 10_000 });

	const viewport = panel.locator('div').first();
	const metrics = await viewport.evaluate((element) => {
		const diagram = element.querySelector('svg');
		const rect = diagram?.getBoundingClientRect();
		return {
			scrollHeight: element.scrollHeight,
			clientHeight: element.clientHeight,
			scrollWidth: element.scrollWidth,
			clientWidth: element.clientWidth,
			svgWidth: rect?.width ?? 0
		};
	});

	expect(metrics.svgWidth).toBeGreaterThan(0);
	expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight + 1);
	expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
});

test('mermaid authoring preview grows the panel within the available area on hover', async ({
	page
}) => {
	const chain = Array.from(
		{ length: 10 },
		(_, index) => `N${index}["Node label ${index}"] --> N${index + 1}["Node label ${index + 1}"]`
	).join('\n');
	const markdown = ['```mermaid', 'graph LR', chain, '```'].join('\n');
	const { panel } = await openMermaidPreview(page, markdown, 'N0[');

	const svg = panel.locator('svg');
	await expect(svg).toBeVisible({ timeout: 10_000 });
	expect(await svg.evaluate((element) => getComputedStyle(element).transitionDuration)).not.toBe(
		'0s'
	);
	expect(await panel.evaluate((element) => getComputedStyle(element).transitionDuration)).not.toBe(
		'0s'
	);
	const svgWidth = () => svg.evaluate((element) => element.getBoundingClientRect().width);
	const panelBox = await panel.boundingBox();
	expect(panelBox).not.toBeNull();
	if (!panelBox) return;

	const fitWidth = await svgWidth();
	await page.mouse.move(panelBox.x + panelBox.width / 2, panelBox.y + panelBox.height / 2);
	await expect.poll(svgWidth).toBeGreaterThan(fitWidth * 1.5);
	await expect
		.poll(() => panel.boundingBox().then((box) => box?.width ?? 0))
		.toBeGreaterThan(panelBox.width + 100);

	const zoomedPanelBox = await panel.boundingBox();
	expect(zoomedPanelBox?.width).toBeGreaterThan(panelBox.width + 100);
	expect(zoomedPanelBox?.height).toBeGreaterThan(panelBox.height);

	// The grown panel must stay clear of the navigation sidebar.
	const sidebarRight = await page
		.locator('.app-sidebar')
		.evaluate((element) => element.getBoundingClientRect().right);
	expect(zoomedPanelBox?.x ?? 0).toBeGreaterThanOrEqual(sidebarRight);

	// Moving into the expanded area but outside the original compact panel shrinks it.
	expect(zoomedPanelBox).not.toBeNull();
	if (!zoomedPanelBox) return;
	expect(zoomedPanelBox.x).toBeLessThan(panelBox.x);
	await page.mouse.move(zoomedPanelBox.x + 8, zoomedPanelBox.y + 8);
	await expect.poll(svgWidth).toBeLessThan(fitWidth * 1.05);
	await expect
		.poll(() => panel.boundingBox().then((box) => box?.width ?? 0))
		.toBeCloseTo(panelBox.width, 1);
});

test('mermaid authoring preview keeps tall hover panels clear of note headings', async ({
	page
}) => {
	const chain = Array.from(
		{ length: 20 },
		(_, index) =>
			`N${index}["Step number ${index} with a long label"] --> N${index + 1}["Step number ${index + 1} with a long label"]`
	).join('\n');
	const markdown = ['```mermaid', 'graph TD', chain, '```'].join('\n');
	const { panel } = await openMermaidPreview(page, markdown, 'N0[');

	const svg = panel.locator('svg');
	await expect(svg).toBeVisible({ timeout: 10_000 });
	const panelBox = await panel.boundingBox();
	expect(panelBox).not.toBeNull();
	if (!panelBox) return;

	const headingBottom = await page
		.locator('.journal-day-active > header')
		.evaluate((element) => element.getBoundingClientRect().bottom);
	await page.mouse.move(panelBox.x + panelBox.width / 2, panelBox.y + panelBox.height / 2);
	await expect
		.poll(() => panel.boundingBox().then((box) => box?.height ?? 0))
		.toBeGreaterThan(panelBox.height + 50);

	const expandedPanelBox = await panel.boundingBox();
	expect(expandedPanelBox?.y ?? 0).toBeGreaterThanOrEqual(headingBottom);

	await page.mouse.move(10, 10);
	await expect
		.poll(() => panel.boundingBox().then((box) => box?.height ?? 0))
		.toBeCloseTo(panelBox.height, 1);
});

test('mermaid authoring preview recolours with the theme', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'dark' });
	const markdown = ['```mermaid', 'graph LR', 'A --> B', '```'].join('\n');
	const { panel } = await openMermaidPreview(page, markdown, 'A --> B');

	const svg = panel.locator('svg');
	await expect(svg).toBeVisible({ timeout: 10_000 });
	const markup = () => svg.evaluate((element) => element.innerHTML);

	await expect.poll(markup).toContain('#292524');
	await expect.poll(markup).toContain('#a8a29e');

	await page.evaluate(() => {
		document.documentElement.dataset.theme = 'light';
	});

	await expect.poll(markup).toContain('#eee');
	await expect.poll(markup).toContain('#666');
});
