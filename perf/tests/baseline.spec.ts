import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import type { CDPSession } from 'playwright-core';
import { readDataset } from '../lib/dataset';
import {
	cdpDelta,
	cdpMetrics,
	createSession,
	installPerfObserver,
	readPerf,
	resetPerf
} from '../lib/measure';
import { writeReport, type ReportMetadata, type RunResult } from '../lib/report';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dataset = readDataset(root);
const runs = Number(process.env.PERF_RUNS ?? 1);
const results: RunResult[] = [];
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const outputDirectory = path.join(root, 'perf/results', timestamp);

interface MeasureOptions {
	cdp?: boolean;
	run?: number;
	detail?: Record<string, number | string>;
}

test('work profile baseline', async ({ page }) => {
	test.setTimeout(15 * 60_000);

	await installPerfObserver(page);
	const session = await createSession(page);

	// Setup only: restore the dataset once so the read-only scenarios have data.
	// Backup and restore are intentionally not measured; they are maintenance
	// actions, not daily interactions.
	await page.goto('/settings/backup?perf=1');
	await expect(page.getByRole('heading', { name: 'Backup & restore' })).toBeVisible();

	page.once('dialog', (dialog) => void dialog.accept());
	const restoreDownload = page.waitForEvent('download');
	await page.setInputFiles('#restore-backup', dataset.zipPath);
	const preRestoreBackup = await restoreDownload;
	await preRestoreBackup.path();
	await preRestoreBackup.delete();
	await expect(
		page.getByText(new RegExp(`Restored ${dataset.counts.notes} notes`)).first()
	).toBeVisible({ timeout: 120_000 });

	for (let run = 1; run <= runs; run += 1) {
		await measure(
			page,
			session,
			'notes-list',
			async () => {
				await page.goto('/notes?perf=1');
				await expect(page.getByRole('heading', { name: 'All notes' })).toBeVisible();
				await expect(page.getByText(`${dataset.counts.pages} notes`).first()).toBeVisible();
			},
			{ cdp: false, run }
		);

		await page.goto('/settings?perf=1');
		await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
		await expect(page.locator('[data-library-ready="true"]')).toBeVisible();

		await measure(
			page,
			session,
			'search-cold',
			async () => {
				await openPalette(page);
				const dialog = page.getByRole('dialog', { name: 'Search notes' });
				await dialog.getByPlaceholder('Search all notes…').fill('chicken');
				await expect(
					dialog.locator('li button').filter({ hasText: 'Chicken Stock' }).first()
				).toBeVisible();
			},
			{ cdp: true, run }
		);

		await page.keyboard.press('Escape');

		await measure(
			page,
			session,
			'search-warm',
			async () => {
				await openPalette(page);
				const dialog = page.getByRole('dialog', { name: 'Search notes' });
				await dialog.getByPlaceholder('Search all notes…').fill('dinner');
				await expect(dialog.getByText('Weeknight Dinners').first()).toBeVisible();
			},
			{ cdp: true, run }
		);

		await page.keyboard.press('Escape');

		// Typing at a human pace. One scan per keystroke versus one per pause is
		// visible in the number of `search:run` samples and in script time.
		await measure(
			page,
			session,
			'search-typing',
			async () => {
				await openPalette(page);
				const dialog = page.getByRole('dialog', { name: 'Search notes' });
				const input = dialog.getByPlaceholder('Search all notes…');
				await input.click();
				await page.keyboard.type('weeknight', { delay: 45 });
				await expect(dialog.getByText('Weeknight Dinners').first()).toBeVisible();
			},
			{ cdp: true, run }
		);

		await page.keyboard.press('Escape');

		// Steady state: after the background warm-up has finished, the first
		// search in a fresh session should be as fast as a repeat search.
		await page.goto('/settings?perf=1');
		await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
		await expect(page.locator('[data-library-warm="true"]')).toBeVisible({ timeout: 30_000 });

		await measure(
			page,
			session,
			'search-after-warmup',
			async () => {
				await openPalette(page);
				const dialog = page.getByRole('dialog', { name: 'Search notes' });
				await dialog.getByPlaceholder('Search all notes…').fill('chicken');
				await expect(
					dialog.locator('li button').filter({ hasText: 'Chicken Stock' }).first()
				).toBeVisible();
			},
			{ cdp: true, run }
		);

		await page.keyboard.press('Escape');

		await measure(
			page,
			session,
			'tag-dominant',
			async () => {
				await page.goto('/tags/weeknight?perf=1');
				await expect(page.getByRole('heading', { name: '#weeknight' })).toBeVisible();
				await expect(page.getByText('35 notes').first()).toBeVisible();
			},
			{ cdp: false, run }
		);

		await measure(
			page,
			session,
			'tasks-today',
			async () => {
				await page.goto('/tasks?perf=1');
				await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible();
				await expect(page.getByText(/149 open tasks · 1168 completed/)).toBeVisible();
			},
			{ cdp: false, run }
		);

		await measure(
			page,
			session,
			'journal-heavy',
			async () => {
				await page.goto(`/journal/${dataset.heavyJournal.journalDate}?perf=1`);
				await expect(page.locator('.cm-content').first()).toBeVisible();
			},
			{ cdp: false, run }
		);

		await measure(
			page,
			session,
			'note-longest',
			async () => {
				await page.goto(`/notes/${dataset.longestPage.slug}?perf=1`);
				await expect(page.locator('.cm-content')).toBeVisible();
			},
			{ cdp: false, run }
		);

		await measure(
			page,
			session,
			'backlinks-hub',
			async () => {
				await page.goto(`/notes/${dataset.hub.slug}?perf=1`);
				await expect(page.locator('.cm-content')).toBeVisible();
				await expect(page.locator('[aria-label="Backlinks"]')).toBeVisible();
			},
			{ cdp: false, run }
		);
	}

	await page.goto(`/notes/${dataset.longestPage.slug}?perf=1`);
	await expect(page.locator('.cm-content')).toBeVisible();

	const typingDetail: Record<string, number | string> = {};
	await measure(
		page,
		session,
		'typing-save',
		async () => {
			const editor = page.locator('.cm-content');
			await editor.click();
			await page.keyboard.press(process.platform === 'darwin' ? 'Meta+End' : 'Control+End');

			const started = Date.now();
			await page.keyboard.type('\n\nPerformance check.');
			typingDetail.typeMs = Date.now() - started;

			await expect(page.getByText('Unsaved changes', { exact: true })).toBeVisible({
				timeout: 2_000
			});
			await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible({
				timeout: 30_000
			});
		},
		{ cdp: true, detail: typingDetail }
	);

	const metadata: ReportMetadata = {
		generatedAt: new Date().toISOString(),
		dataset: path.relative(root, dataset.zipPath),
		datasetCounts: dataset.counts,
		targets: {
			longestPage: dataset.longestPage.slug ?? '',
			longestPageChars: dataset.longestPage.markdown.length,
			heavyJournal: dataset.heavyJournal.journalDate ?? '',
			heavyJournalChars: dataset.heavyJournal.markdown.length,
			hub: dataset.hub.slug,
			hubBacklinks: dataset.hub.backlinks
		},
		runs,
		environment: {
			platform: process.platform,
			arch: process.arch,
			node: process.version,
			browser: 'Chromium (Playwright)',
			viewport: '1440x900',
			mode: 'dev server (not a production build)',
			hardwareConcurrency: os.cpus().length,
			totalMemoryGb: Math.round(os.totalmem() / 1024 ** 3)
		}
	};

	writeReport(results, outputDirectory, metadata);
	console.log(`Performance results: ${path.relative(root, outputDirectory)}`);
});

async function openPalette(page: Page): Promise<void> {
	const dialog = page.getByRole('dialog', { name: 'Search notes' });
	if (await dialog.isVisible().catch(() => false)) return;

	await page.keyboard.press(process.platform === 'darwin' ? 'Meta+K' : 'Control+K');
	await expect(dialog).toBeVisible();
}

async function measure(
	page: Page,
	session: CDPSession,
	scenario: string,
	action: () => Promise<void>,
	options: MeasureOptions = {}
): Promise<void> {
	await resetPerf(page);
	const before = options.cdp ? await cdpMetrics(session) : undefined;
	const started = Date.now();
	await action();
	const wallMs = Date.now() - started;
	const after = options.cdp ? await cdpMetrics(session) : undefined;
	const perf = await readPerf(page);

	results.push({
		scenario,
		run: options.run ?? 1,
		wallMs,
		longTasks: perf.longTasks,
		measures: perf.measures,
		cdp:
			before && after
				? {
						...cdpDelta(before, after),
						JSHeapUsedSize: after.JSHeapUsedSize ?? 0
					}
				: undefined,
		heapBytes: after?.JSHeapUsedSize,
		detail: options.detail
	});
}
