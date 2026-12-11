import { attachmentPath, saveAttachment } from './attachments';
import { db } from './db';
import kitchenSinkTemplate from './seed/kitchen-sink.md?raw';
import { shiftISODate, todayISO } from '#lib/utils/date';

const SAMPLE_IMAGE = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240" viewBox="0 0 480 240" role="img" aria-label="Kitchen Sink sample image">
	<defs>
		<linearGradient id="background" x1="0" x2="1" y1="0" y2="1">
			<stop offset="0" stop-color="#fafaf9"/>
			<stop offset="1" stop-color="#e7e5e4"/>
		</linearGradient>
	</defs>
	<rect width="480" height="240" rx="24" fill="url(#background)"/>
	<circle cx="80" cy="80" r="34" fill="#292524"/>
	<path d="M60 90h40M80 70v40" stroke="#fafaf9" stroke-width="6" stroke-linecap="round"/>
	<text x="140" y="86" font-family="ui-sans-serif, system-ui" font-size="28" font-weight="600" fill="#292524">Kitchen Sink</text>
	<text x="140" y="118" font-family="ui-sans-serif, system-ui" font-size="16" fill="#78716c">A seeded sample image</text>
	<rect x="140" y="146" width="220" height="10" rx="5" fill="#d6d3d1"/>
	<rect x="140" y="166" width="160" height="10" rx="5" fill="#e7e5e4"/>
</svg>`;

const SAMPLE_FILE = `Kitchen Sink sample file

This file was seeded with the Kitchen Sink note to demonstrate the attachment file card.
Try clicking it: it opens from a local Blob URL.
`;

/** Creates the Getting Started and Kitchen Sink notes when the database is empty. */
export async function seedIfEmpty(): Promise<void> {
	if ((await db.notes.count()) > 0) return;

	const now = new Date();
	const today = todayISO();

	const image = await saveAttachment(
		new Blob([SAMPLE_IMAGE], { type: 'image/svg+xml' }),
		'kitchen-sink.svg'
	);
	const file = await saveAttachment(
		new Blob([SAMPLE_FILE], { type: 'text/plain' }),
		'kitchen-sink.txt'
	);

	const kitchenSinkMarkdown = kitchenSinkTemplate
		.replaceAll('{{imagePath}}', attachmentPath(image))
		.replaceAll('{{filePath}}', attachmentPath(file))
		.replaceAll('{{dueDate}}', shiftISODate(today, 7))
		.replaceAll('{{completedDate}}', today);

	await db.notes.bulkAdd([
		{
			kind: 'page',
			slug: 'getting-started',
			bookmarked: true,
			createdAt: now,
			updatedAt: now,
			markdown: `# Getting Started

This is your local-first notebook. **Markdown is the source of truth**, edited through a WYSIWYG editor, and everything is stored in this browser.

Start with the [Kitchen Sink](/notes/kitchen-sink) to see every supported Markdown element, or jump into the [Journal](/journal).

## Try it

- Write in this note and reload the page: your content persists in IndexedDB.
- Type \`/\` on a new line for the slash command menu.
- Press \`Cmd/Ctrl+Enter\` on a list item to cycle list → unchecked task → checked task.

- [ ] Turn this into a checked task
- [x] Delete this Getting Started note when you are ready

#getting-started
`
		},
		{
			kind: 'page',
			slug: 'kitchen-sink',
			createdAt: now,
			updatedAt: now,
			markdown: kitchenSinkMarkdown
		}
	]);
}
