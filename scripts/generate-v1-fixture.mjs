import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import fs from 'node:fs';

globalThis.self = globalThis;

if (!globalThis.FileReader) {
	globalThis.FileReader = class FileReader {
		result = null;
		error = null;
		onload = null;
		onerror = null;

		readAsText(blob) {
			blob.text().then(
				(text) => {
					this.result = text;
					this.onload?.({ target: this });
				},
				(error) => {
					this.error = error;
					this.onerror?.({ target: this });
				}
			);
		}

		readAsArrayBuffer(blob) {
			blob.arrayBuffer().then(
				(buffer) => {
					this.result = buffer;
					this.onload?.({ target: this });
				},
				(error) => {
					this.error = error;
					this.onerror?.({ target: this });
				}
			);
		}
	};
}

const { exportDB } = await import('dexie-export-import');

const db = new Dexie('myNotesDB');
db.version(2).stores({
	notes: '++id,&slug,dailyNoteDate,lastUpdated',
	streaks: '++id'
});

const png =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n0sAAAAASUVORK5CYII=';

const board = {
	id: 'board-1',
	columns: [
		{ id: 'col-1', title: 'Todo', cards: [{ id: 'card-1', title: 'Task one' }] },
		{ id: 'col-2', title: 'Done', cards: [{ id: 'card-2', title: 'Task two' }] }
	]
};

const notes = [
	{
		id: 1,
		slug: 'project-alpha',
		subject: 'Project Alpha',
		text: 'Project Alpha notes #work',
		html: `<p>Project Alpha notes #work</p><p>See the <span data-type="mention" data-id="welcome-note" data-label="Welcome Note">@Welcome Note</span> page.</p><ul data-type="taskList"><li data-type="taskItem" data-checked="true" data-todoid="todo-1" data-todo-completed="2026-01-02T10:00:00.000Z"><label><input type="checkbox" checked><span></span></label><div><p>Done task</p></div></li><li data-type="taskItem" data-checked="false" data-todoid="todo-2"><label><input type="checkbox"><span></span></label><div><p>Open task @due(2026-12-11)</p></div></li></ul>`,
		todos: [
			{
				checked: true,
				completedDate: new Date('2026-01-02T10:00:00.000Z'),
				level: 0,
				text: 'Done task',
				todoId: 'todo-1'
			},
			{
				checked: false,
				level: 0,
				text: 'Open task @due(2026-12-11)',
				todoId: 'todo-2'
			}
		],
		linksTo: ['welcome-note'],
		backlinks: [],
		bookmarked: true,
		createdDate: new Date('2025-12-01T09:00:00.000Z'),
		lastUpdated: new Date('2026-01-02T10:00:00.000Z')
	},
	{
		id: 2,
		slug: 'welcome-note',
		subject: 'Welcome Note',
		text: 'Welcome',
		html: `<h1>Welcome Note</h1><p>This note already had an H1.</p><p>Image: <img src="${png}" alt="dot"></p>`,
		json: {},
		createdDate: new Date('2025-11-20T09:00:00.000Z'),
		lastUpdated: new Date('2025-11-20T09:00:00.000Z')
	},
	{
		id: 3,
		slug: '2026-12-04',
		subject: 'Fri, December 4th, 2026',
		dailyNoteDate: new Date(2026, 11, 4),
		text: 'Today',
		html: `<p>Today I worked on <span data-type="mention" data-id="project-alpha" data-label="Project Alpha">@Project Alpha</span>.</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false" data-todoid="todo-3"><label><input type="checkbox"><span></span></label><div><p>Journal task</p></div></li></ul><p><svelte-date-component date="2026-12-04">2026-12-04</svelte-date-component></p><svelte-mermaid-component code="flowchart TD
A[Start] --&gt; B[End]" view="split"></svelte-mermaid-component><svelte-kanban-component board="${JSON.stringify(
			board
		).replaceAll('"', '&quot;')}"></svelte-kanban-component>`,
		todos: [
			{
				checked: false,
				level: 0,
				text: 'Journal task',
				todoId: 'todo-3'
			}
		],
		linksTo: ['project-alpha'],
		backlinks: [],
		createdDate: new Date(2026, 11, 4, 8, 0, 0),
		lastUpdated: new Date(2026, 11, 4, 17, 30, 0)
	},
	{
		id: 4,
		slug: 'empty-note',
		subject: 'Empty Note',
		text: '   ',
		html: '',
		json: {},
		createdDate: new Date('2025-10-01T09:00:00.000Z'),
		lastUpdated: new Date('2025-10-01T09:00:00.000Z')
	}
];

await db.notes.bulkPut(notes);
await db.streaks.bulkPut([
	{
		id: 1,
		title: 'Daily writing',
		dates: ['2026-12-01', '2026-12-02', '2026-12-03'],
		excludedDates: [],
		includesWeekends: true,
		strictEntry: false,
		status: 'active'
	}
]);

const blob = await exportDB(db, { prettyJson: true });
const text = await blob.text();

fs.mkdirSync('e2e/fixtures', { recursive: true });
fs.writeFileSync('e2e/fixtures/v1-my-notes-backup.json', text);
console.log(`Wrote e2e/fixtures/v1-my-notes-backup.json (${text.length} bytes)`);

await db.close();

const workDb = new Dexie('work_db');
workDb.version(2).stores({
	notes: '++id,&slug,dailyNoteDate,lastUpdated',
	streaks: '++id'
});
await workDb.notes.put({
	id: 10,
	slug: 'work-note',
	subject: 'Work Note',
	text: 'Work notes #work',
	html: '<p>Work notes #work</p><p>This came from the Work space.</p>',
	json: {},
	bookmarked: false,
	createdDate: new Date('2025-12-10T09:00:00.000Z'),
	lastUpdated: new Date('2025-12-10T09:00:00.000Z')
});

const workBlob = await exportDB(workDb, { prettyJson: true });
const workText = await workBlob.text();
fs.writeFileSync('e2e/fixtures/v1-work-backup.json', workText);
console.log(`Wrote e2e/fixtures/v1-work-backup.json (${workText.length} bytes)`);

await workDb.close();
