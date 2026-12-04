export type DexieRow = Record<string, unknown>;

export interface ParsedDexieExport {
	databaseName: string;
	databaseVersion: number;
	tables: Map<string, DexieRow[]>;
}

interface DexieChunk {
	tableName?: string;
	rows?: DexieRow[];
}

function getAtPath(value: unknown, path: string): unknown {
	let current: unknown = value;
	for (const segment of path.split('.')) {
		if (current === null || typeof current !== 'object') return undefined;
		current = (current as Record<string, unknown>)[segment];
	}
	return current;
}

function setAtPath(value: unknown, path: string, next: unknown): void {
	const segments = path.split('.');
	let current = value as Record<string, unknown>;
	for (let index = 0; index < segments.length - 1; index += 1) {
		const segment = segments[index];
		const child = current[segment];
		if (child === null || typeof child !== 'object') return;
		current = child as Record<string, unknown>;
	}
	current[segments[segments.length - 1]] = next;
}

function reviveValue(value: unknown, type: string): unknown {
	switch (type) {
		case 'date':
			if (value instanceof Date) return value;
			if (typeof value === 'number') return new Date(value);
			if (typeof value === 'string') return new Date(value);
			return value;
		case 'bigint':
			return typeof value === 'string' ? BigInt(value) : value;
		default:
			return value;
	}
}

export function reviveDexieRow(row: DexieRow): DexieRow {
	const types = row.$types;
	if (!types || typeof types !== 'object') return row;

	for (const [path, type] of Object.entries(types as Record<string, string>)) {
		const value = getAtPath(row, path);
		if (value !== undefined) {
			setAtPath(row, path, reviveValue(value, type));
		}
	}

	delete row.$types;
	return row;
}

export function toDate(value: unknown): Date | undefined {
	if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
	if (typeof value === 'number') {
		const date = new Date(value);
		return Number.isNaN(date.getTime()) ? undefined : date;
	}
	if (typeof value === 'string') {
		const date = new Date(value);
		return Number.isNaN(date.getTime()) ? undefined : date;
	}
	return undefined;
}

export function parseDexieExport(input: unknown): ParsedDexieExport {
	if (!input || typeof input !== 'object') {
		throw new Error('This file is not a Dexie backup.');
	}

	const root = input as {
		formatName?: string;
		data?: {
			databaseName?: string;
			databaseVersion?: number;
			data?: DexieChunk[];
			tables?: Array<{ name?: string; rows?: DexieRow[] }>;
		};
	};

	if (root.formatName !== 'dexie' || !root.data) {
		throw new Error('This file is not a Dexie backup exported by My Notes v1.');
	}

	const tables = new Map<string, DexieRow[]>();

	if (Array.isArray(root.data.data)) {
		for (const chunk of root.data.data) {
			if (!chunk.tableName || !Array.isArray(chunk.rows)) continue;
			const rows = tables.get(chunk.tableName) ?? [];
			rows.push(...chunk.rows.map(reviveDexieRow));
			tables.set(chunk.tableName, rows);
		}
	} else if (Array.isArray(root.data.tables)) {
		for (const table of root.data.tables) {
			if (!table.name || !Array.isArray(table.rows)) continue;
			tables.set(table.name, table.rows.map(reviveDexieRow));
		}
	}

	if (tables.size === 0) {
		throw new Error('The backup contains no tables.');
	}

	return {
		databaseName: root.data.databaseName ?? 'myNotesDB',
		databaseVersion: root.data.databaseVersion ?? 1,
		tables
	};
}
