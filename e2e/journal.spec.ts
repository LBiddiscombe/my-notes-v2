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

test('a Journal Entry persists by date and clears when empty', async ({ page }) => {
	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toBeVisible();

	await page.locator('.cm-content').click();
	await page.keyboard.type('Journal entry from Playwright');
	await page.waitForTimeout(900);

	const today = todayISO();
	await page.goto(`/journal/${today}`);
	await expect(page.locator('.cm-content')).toContainText('Journal entry from Playwright');

	await page.reload();
	await expect(page.locator('.cm-content')).toContainText('Journal entry from Playwright');

	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+a');
	await page.keyboard.press('Backspace');
	await page.waitForTimeout(900);

	await page.reload();
	await expect(page.locator('.cm-placeholder')).toContainText('Write about this day…');
});

test('the windowed journal has one live editor and read-only neighbours', async ({ page }) => {
	const today = todayISO();
	const yesterday = shiftDate(today, -1);

	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toHaveCount(1);

	await page.locator(`#journal-day-${yesterday} header button`).first().click();
	await expect(page.locator(`#journal-day-${yesterday} .cm-content`)).toHaveCount(1);
	await expect(page.locator(`#journal-day-${yesterday} .cm-content`)).toBeFocused();
	await expect(page.locator('.cm-content')).toHaveCount(1);

	await page.locator(`#journal-day-${yesterday} .cm-content`).click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('Yesterday windowed entry');
	await page.waitForTimeout(900);

	await page.goto('/journal');
	await expect(page.locator(`#journal-day-${today} .cm-content`)).toHaveCount(1);
	await expect(page.locator(`#journal-day-${yesterday} .cm-content`)).toHaveCount(0);
	await expect(page.locator(`#journal-day-${yesterday} .markdown-body`)).toContainText(
		'Yesterday windowed entry'
	);
});

test('wrapped nested list text hangs under the first line content', async ({ page }) => {
	await page.setViewportSize({ width: 800, height: 900 });
	await page.goto('/journal');
	const editor = page.locator('.cm-content');
	await expect(editor).toBeVisible();
	await editor.click();
	const long =
		'This is a very long nested list description that should wrap onto several lines so the continuation text aligns under the content.';
	await page.keyboard.insertText(
		[`1. First ${long}`, '2. Second', '3. Third', '4. Fourth', `   1. Child ${long}`].join('\n')
	);
	await page.waitForTimeout(200);

	const line = page.locator('.cm-line').filter({ hasText: 'Child' });
	const rows = await line.evaluate((element) => {
		const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
		const byLine = new Map<number, number>();
		let node = walker.nextNode();
		while (node) {
			if (/Child/.test(node.textContent ?? '')) {
				const range = document.createRange();
				range.selectNodeContents(node);
				for (const rect of [...range.getClientRects()]) {
					if (rect.width < 2) continue;
					const y = Math.round(rect.y);
					byLine.set(y, Math.min(byLine.get(y) ?? Infinity, Math.round(rect.x)));
				}
			}
			node = walker.nextNode();
		}
		return [...byLine.entries()].sort((a, b) => a[0] - b[0]).map(([, x]) => x);
	});

	expect(rows.length).toBeGreaterThan(1);
	for (const x of rows.slice(1)) expect(Math.abs(x - rows[0])).toBeLessThanOrEqual(1);
});

test('clicking a later day keeps the clicked content in place', async ({ page }) => {
	const today = todayISO();
	const later = shiftDate(today, 3);

	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toHaveCount(1);

	// Give the later day enough content that switching it to an editor changes its height.
	await page.locator(`#journal-day-${later} header button`).first().click();
	await expect(page.locator(`#journal-day-${later} .cm-content`)).toBeFocused();
	const items = Array.from({ length: 16 }, (_, index) => `- List item ${index + 1}`).join('\n');
	await page.keyboard.type(items);
	await page.waitForTimeout(900);

	// Make today active again so the later day renders as a preview.
	await page.locator(`#journal-day-${today} header button`).first().click();
	await expect(page.locator(`#journal-day-${today} .cm-content`)).toBeFocused();
	await page.waitForTimeout(1600);

	// Cancel any remaining initial scroll anchoring before positioning the preview.
	await page.mouse.wheel(0, 1);
	await page.evaluate((id) => {
		const container = document.querySelector<HTMLElement>('div.relative.h-full.overflow-y-auto');
		const section = document.getElementById(`journal-day-${id}`);
		if (!container || !section) return;
		container.scrollTop = section.offsetTop + section.offsetHeight - 600;
	}, later);
	await page.waitForTimeout(300);

	const before = await page.evaluate((id) => {
		const section = document.getElementById(`journal-day-${id}`);
		const items = section?.querySelectorAll('.markdown-body li') ?? [];
		const last = items[items.length - 1] as HTMLElement | undefined;
		const next = section?.nextElementSibling;
		if (!last) return null;
		const rect = last.getBoundingClientRect();
		return {
			x: rect.x + 24,
			y: rect.y + rect.height / 2,
			nextTop: next?.getBoundingClientRect().top ?? null
		};
	}, later);

	expect(before).not.toBeNull();
	await page.mouse.click(before!.x, before!.y);
	await page.waitForTimeout(400);

	await expect(page.locator(`#journal-day-${later} .cm-content`)).toBeFocused();
	const after = await page.evaluate((id) => {
		const next = document.getElementById(`journal-day-${id}`)?.nextElementSibling;
		return next?.getBoundingClientRect().top ?? null;
	}, later);

	expect(after).not.toBeNull();
	// The following day used to jump by roughly a whole section height when the day shrank.
	expect(Math.abs(after! - before!.nextTop!)).toBeLessThan(80);
});
