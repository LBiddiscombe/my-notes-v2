/**
 * A profile is a spec sheet, not note content.
 *
 * Each number is a target for the generator. The `work` profile was calibrated
 * from the real library's Library stats report on 2026-12-12. The `smoke` profile
 * is a small fixture used by tests and quick checks.
 *
 * Keep profiles in git. Keep generated ZIPs in `datasets/`, which is gitignored.
 */
export const workProfile = {
	name: 'work',
	description: 'Calibrated from the real work library on 2026-12-12.',
	seed: 20261212,
	today: '2026-12-12',

	notes: {
		pages: 184,
		journals: 880,
		journalSpanDays: 1724,
		// The real library has a Journal Entry dated 2027-01-01, 20 days after the report.
		latestJournalOffsetDays: 20,
		bookmarked: 9,
		trashed: 0,
		// Markdown characters across Page Notes. Long tail: a few very long notes.
		pageChars: { sum: 673489, min: 20, p50: 1986, p90: 10029, p99: 26174, max: 29133 },
		// Journal Entries are much shorter, with a smaller long tail.
		journalChars: { sum: 1114235, min: 4, p50: 773, p90: 3120, p99: 7841, max: 12482 }
	},

	tasks: {
		total: 1317,
		open: 149,
		completed: 1168,
		withDueDate: 1,
		withCompletedDate: 1143,
		// Almost every Task lives in a Journal Entry and carries a Planned Day.
		inJournals: 1256,
		openCarriedOver: 141,
		notesWithTasks: 521,
		pageTaskNotes: 20,
		journalTaskNotes: 501,
		// Tasks per Note, over Notes that have at least one Task.
		perNote: { min: 1, p50: 2, p90: 5, p99: 11, max: 22 }
	},

	tags: {
		// Fourteen tags, but one dominates. Counts are Notes per Tag.
		definitions: [
			['weeknight', 35],
			['baking', 3],
			['italian', 3],
			['vegan', 2],
			['slow-cooker', 2],
			['dessert', 2],
			['breakfast', 2],
			['soup', 2],
			['grill', 2],
			['meal-prep', 1],
			['gluten-free', 1],
			['thai', 1],
			['mexican', 1],
			['technique', 1]
		],
		notesWithTags: 54
	},

	links: {
		internal: 177,
		external: 1424,
		externalNotes: 420,
		notesWithLinks: 114,
		pageSources: 100,
		journalSources: 14,
		// Distinct source Notes per target. The real report's top ten plus a tail.
		targetFanout: [
			18,
			17,
			12,
			10,
			7,
			7,
			7,
			6,
			6,
			5,
			...Array(10).fill(3),
			...Array(10).fill(2),
			...Array(25).fill(1)
		],
		// One target is only linked to by itself, so it has no Backlinks.
		selfLinks: 1,
		// Duplicate links keep the raw internal count at 177 without changing fan-out.
		duplicateLinks: 6,
		externalPerNote: { min: 1, p50: 2, p90: 5, p99: 8, max: 9 }
	},

	attachments: {
		count: 58,
		totalBytes: 11190926,
		notesWithAttachments: 36,
		pageNotes: 30,
		journalNotes: 6,
		// Real attachment sizes: a tiny icon, a median photo and one large photo.
		sizes: { min: 164, p50: 126529, p90: 404587, p99: 1343573, max: 1343573 }
	},

	content: {
		// Mermaid notes are also fenced-code notes, so 21 + 19 = 40.
		notesWithFencedCode: 40,
		notesWithTables: 30,
		notesWithMermaid: 21,
		notesWithHtml: 8,
		notesWithImages: 36
	}
};

/** A tiny profile for tests and quick smoke runs. */
export const smokeProfile = {
	name: 'smoke',
	description: 'Small deterministic dataset for tests and quick checks.',
	seed: 1,
	today: '2026-12-12',

	notes: {
		pages: 8,
		journals: 16,
		journalSpanDays: 40,
		latestJournalOffsetDays: 3,
		bookmarked: 1,
		trashed: 0,
		pageChars: { sum: 24000, min: 80, p50: 2500, p90: 6000, p99: 9000, max: 9000 },
		journalChars: { sum: 14000, min: 20, p50: 700, p90: 2000, p99: 3000, max: 3000 }
	},

	tasks: {
		total: 60,
		open: 8,
		completed: 52,
		withDueDate: 1,
		withCompletedDate: 48,
		inJournals: 50,
		openCarriedOver: 6,
		notesWithTasks: 24,
		pageTaskNotes: 4,
		journalTaskNotes: 20,
		perNote: { min: 1, p50: 2, p90: 4, p99: 6, max: 8 }
	},

	tags: {
		definitions: [
			['weeknight', 4],
			['baking', 2],
			['vegan', 1],
			['soup', 1]
		],
		notesWithTags: 6
	},

	links: {
		internal: 12,
		external: 30,
		externalNotes: 10,
		notesWithLinks: 8,
		pageSources: 7,
		journalSources: 1,
		targetFanout: [3, 2, 2, 1],
		selfLinks: 1,
		duplicateLinks: 3,
		externalPerNote: { min: 1, p50: 2, p90: 5, p99: 7, max: 8 }
	},

	attachments: {
		count: 3,
		totalBytes: 300000,
		notesWithAttachments: 3,
		pageNotes: 2,
		journalNotes: 1,
		sizes: { min: 20000, p50: 100000, p90: 180000, p99: 200000, max: 200000 }
	},

	content: {
		notesWithFencedCode: 3,
		notesWithTables: 2,
		notesWithMermaid: 1,
		notesWithHtml: 1,
		notesWithImages: 3
	}
};

export const profiles = {
	work: workProfile,
	smoke: smokeProfile
};
