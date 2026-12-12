import type { Page } from '@playwright/test';
import type { CDPSession } from 'playwright-core';

interface PerfWindow extends Window {
	__perfLongTasks?: LongTask[];
}

export interface LongTask {
	name: string;
	startTime: number;
	duration: number;
}

export interface AppMeasure {
	name: string;
	startTime: number;
	duration: number;
}

export interface PerfSnapshot {
	measures: AppMeasure[];
	longTasks: LongTask[];
}

const TRACKED_METRICS = ['TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration'];

export async function installPerfObserver(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const longTasks: LongTask[] = [];
		(window as PerfWindow).__perfLongTasks = longTasks;

		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) {
				longTasks.push({
					name: entry.name,
					startTime: entry.startTime,
					duration: entry.duration
				});
			}
		}).observe({ entryTypes: ['longtask'] });
	});
}

export async function resetPerf(page: Page): Promise<void> {
	await page.evaluate(() => {
		performance.clearMarks();
		performance.clearMeasures();
		(window as PerfWindow).__perfLongTasks = [];
	});
}

export async function readPerf(page: Page): Promise<PerfSnapshot> {
	return page.evaluate(() => ({
		measures: performance.getEntriesByType('measure').map((entry) => ({
			name: entry.name,
			startTime: entry.startTime,
			duration: entry.duration
		})),
		longTasks: (window as PerfWindow).__perfLongTasks ?? []
	}));
}

export async function createSession(page: Page): Promise<CDPSession> {
	const session = await page.context().newCDPSession(page);
	await session.send('Performance.enable');
	return session;
}

export async function cdpMetrics(session: CDPSession): Promise<Record<string, number>> {
	const { metrics } = await session.send('Performance.getMetrics');
	return Object.fromEntries(
		metrics.map((metric: { name: string; value: number }) => [
			metric.name,
			TRACKED_METRICS.includes(metric.name) ? metric.value * 1000 : metric.value
		])
	);
}

export function cdpDelta(
	before: Record<string, number>,
	after: Record<string, number>
): Record<string, number> {
	return Object.fromEntries(
		TRACKED_METRICS.map((name) => [name, (after[name] ?? 0) - (before[name] ?? 0)])
	);
}
