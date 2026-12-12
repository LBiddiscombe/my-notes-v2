import fs from 'node:fs';
import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';

export interface DatasetNote {
	id: number;
	kind: 'page' | 'journal';
	slug?: string;
	journalDate?: string;
	markdown: string;
}

export interface DatasetInfo {
	zipPath: string;
	notes: DatasetNote[];
	counts: {
		notes: number;
		pages: number;
		journals: number;
		attachments: number;
	};
	longestPage: DatasetNote;
	heavyJournal: DatasetNote;
	hub: { slug: string; backlinks: number };
}

/**
 * Reads the generated work backup directly so scenarios can target the longest
 * Note, the heaviest Journal day and the most-linked hub Note.
 */
export function readDataset(root = process.cwd()): DatasetInfo {
	const zipPath =
		process.env.PERF_DATASET ?? path.join(root, 'datasets/work-20261212/v2-backup.zip');

	if (!fs.existsSync(zipPath)) {
		throw new Error(
			`Missing ${zipPath}. Run: npm run data:generate -- --profile work --seed 20261212`
		);
	}

	const unzipped = unzipSync(new Uint8Array(fs.readFileSync(zipPath)));
	const database = unzipped['database.json'];
	if (!database) throw new Error('The dataset ZIP has no database.json');

	const manifest = JSON.parse(strFromU8(database)) as {
		notes: DatasetNote[];
		attachments: unknown[];
	};
	const pages = manifest.notes.filter((note) => note.kind === 'page');
	const journals = manifest.notes.filter((note) => note.kind === 'journal');

	if (pages.length === 0 || journals.length === 0) {
		throw new Error('The dataset has no Page Notes or Journal Entries');
	}

	const longestPage = pages.reduce((longest, note) =>
		note.markdown.length >= longest.markdown.length ? note : longest
	);
	const heavyJournal = journals.reduce((heavy, note) =>
		note.markdown.length >= heavy.markdown.length ? note : heavy
	);

	const backlinks = new Map<string, number>();
	for (const note of manifest.notes) {
		for (const match of note.markdown.matchAll(/\]\(\/notes\/([^)]+)\)/g)) {
			backlinks.set(match[1], (backlinks.get(match[1]) ?? 0) + 1);
		}
	}
	const [hubSlug, hubCount] = [...backlinks.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];

	return {
		zipPath,
		notes: manifest.notes,
		counts: {
			notes: manifest.notes.length,
			pages: pages.length,
			journals: journals.length,
			attachments: manifest.attachments.length
		},
		longestPage,
		heavyJournal,
		hub: { slug: hubSlug, backlinks: hubCount }
	};
}
