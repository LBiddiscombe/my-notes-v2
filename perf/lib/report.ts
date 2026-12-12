import fs from 'node:fs';
import path from 'node:path';
import type { AppMeasure, LongTask } from './measure';

export interface RunResult {
	scenario: string;
	run: number;
	wallMs: number;
	longTasks: LongTask[];
	measures: AppMeasure[];
	cdp?: Record<string, number>;
	heapBytes?: number;
	detail?: Record<string, number | string>;
}

export interface ReportMetadata {
	generatedAt: string;
	dataset: string;
	datasetCounts: Record<string, number>;
	targets: Record<string, string | number>;
	runs: number;
	environment: Record<string, string | number>;
}

export function writeReport(
	results: RunResult[],
	outputDirectory: string,
	metadata: ReportMetadata
): void {
	fs.mkdirSync(outputDirectory, { recursive: true });
	fs.writeFileSync(
		path.join(outputDirectory, 'metrics.json'),
		JSON.stringify({ metadata, results }, null, 2)
	);
	fs.writeFileSync(path.join(outputDirectory, 'summary.md'), renderSummary(results, metadata));
}

function renderSummary(results: RunResult[], metadata: ReportMetadata): string {
	const scenarios = [...new Set(results.map((result) => result.scenario))];
	const lines: string[] = [
		'# Performance baseline',
		'',
		`Generated: ${metadata.generatedAt}`,
		`Dataset: \`${metadata.dataset}\``,
		`Runs per read-only scenario: ${metadata.runs}`,
		'',
		'## Environment',
		'',
		...Object.entries(metadata.environment).map(([key, value]) => `- ${key}: ${value}`),
		'',
		'## Scenarios',
		'',
		'| Scenario | Runs | Wall p50 | Wall p95 | Long tasks | Long-task ms | Max task | Heap |',
		'| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
	];

	for (const scenario of scenarios) {
		const runs = results.filter((result) => result.scenario === scenario);
		const wall = runs.map((run) => run.wallMs);
		const longTaskCounts = runs.map((run) => run.longTasks.length);
		const longTaskMs = runs.map((run) =>
			run.longTasks.reduce((total, task) => total + task.duration, 0)
		);
		const maxLongTask = runs.map((run) =>
			run.longTasks.reduce((maximum, task) => Math.max(maximum, task.duration), 0)
		);
		const heaps = runs
			.map((run) => run.heapBytes)
			.filter((value): value is number => typeof value === 'number');

		lines.push(
			`| ${scenario} | ${runs.length} | ${formatMs(median(wall))} | ${formatMs(
				percentile(wall, 0.95)
			)} | ${formatNumber(median(longTaskCounts))} | ${formatMs(
				median(longTaskMs)
			)} | ${formatMs(median(maxLongTask))} | ${formatBytes(median(heaps))} |`
		);
	}

	const measureRows = scenarios.flatMap((scenario) => {
		const runs = results.filter((result) => result.scenario === scenario);
		const byName = new Map<string, number[]>();

		for (const run of runs) {
			for (const measure of run.measures) {
				const values = byName.get(measure.name) ?? [];
				values.push(measure.duration);
				byName.set(measure.name, values);
			}
		}

		return [...byName.entries()].map(
			([name, values]) =>
				`| ${scenario} | ${name} | ${formatMs(median(values))} | ${values.length} |`
		);
	});

	if (measureRows.length > 0) {
		lines.push(
			'',
			'## Opt-in app measures',
			'',
			'| Scenario | Measure | Median | Samples |',
			'| --- | --- | ---: | ---: |',
			...measureRows
		);
	}

	const cdpRows = scenarios.flatMap((scenario) => {
		const runs = results.filter((result) => result.scenario === scenario && result.cdp);
		const names = new Set<string>();
		for (const run of runs) {
			for (const name of Object.keys(run.cdp ?? {})) names.add(name);
		}

		return [...names].map((name) => {
			const values = runs
				.map((run) => run.cdp?.[name])
				.filter((value): value is number => typeof value === 'number');
			const formatted =
				name === 'JSHeapUsedSize' ? formatBytes(median(values)) : formatMs(median(values));
			return `| ${scenario} | ${name} | ${formatted} |`;
		});
	});

	if (cdpRows.length > 0) {
		lines.push(
			'',
			'## CDP deltas',
			'',
			'| Scenario | Metric | Median |',
			'| --- | --- | ---: |',
			...cdpRows
		);
	}

	lines.push(
		'',
		'## Dataset',
		'',
		...Object.entries(metadata.datasetCounts).map(([key, value]) => `- ${key}: ${value}`),
		'',
		'## Targets',
		'',
		...Object.entries(metadata.targets).map(([key, value]) => `- ${key}: ${value}`),
		''
	);

	return lines.join('\n');
}

function median(values: number[]): number {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor((sorted.length - 1) / 2)];
}

function percentile(values: number[], fraction: number): number {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const index = Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1);
	return sorted[Math.max(0, index)];
}

function formatMs(value: number): string {
	return `${value.toFixed(1)} ms`;
}

function formatNumber(value: number): string {
	return Math.round(value).toLocaleString('en-GB');
}

function formatBytes(value: number): string {
	if (value <= 0) return '—';
	const megabytes = value / (1024 * 1024);
	return `${megabytes.toFixed(1)} MB`;
}
