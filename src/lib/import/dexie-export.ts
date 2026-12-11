export type DexieRow = Record<string, unknown>;

export interface ParsedDexieExport {
	databaseName: string;
	databaseVersion: number;
	tables: Map<string, DexieRow[]>;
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
		// Dexie exports `undefined` as 0 and records it in `$types`; without this
		// the zeros read back as epoch dates.
		case 'undef':
			return undefined;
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

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function malformed(message: string): never {
	throw new Error(`The backup manifest is malformed: ${message}.`);
}

export function parseDexieExport(input: unknown): ParsedDexieExport {
	if (!isRecord(input)) {
		throw new Error('This file is not a Dexie backup.');
	}

	if (input.formatName !== 'dexie') {
		throw new Error('This file is not a Dexie backup exported by My Notes v1.');
	}

	const data = input.data;
	if (!isRecord(data)) {
		throw new Error('The backup manifest is missing its data section.');
	}

	if (data.databaseName !== undefined && typeof data.databaseName !== 'string') {
		malformed('the database name must be text');
	}

	if (data.databaseVersion !== undefined && typeof data.databaseVersion !== 'number') {
		malformed('the database version must be a number');
	}

	const tables = new Map<string, DexieRow[]>();

	const addTable = (name: unknown, rows: unknown, index: number) => {
		if (typeof name !== 'string' || !name.trim()) {
			malformed(`table chunk ${index + 1} has no name`);
		}
		if (!Array.isArray(rows)) {
			malformed(`the "${name}" table is missing its rows`);
		}

		const existing = tables.get(name) ?? [];
		for (const [rowIndex, row] of rows.entries()) {
			if (!isRecord(row)) {
				malformed(`the "${name}" table row ${rowIndex + 1} is not an object`);
			}
			existing.push(reviveDexieRow(row));
		}
		tables.set(name, existing);
	};

	if (Array.isArray(data.data)) {
		for (const [index, chunk] of data.data.entries()) {
			if (!isRecord(chunk)) malformed(`table chunk ${index + 1} is not an object`);
			addTable(chunk.tableName, chunk.rows, index);
		}
	} else if (Array.isArray(data.tables)) {
		for (const [index, table] of data.tables.entries()) {
			if (!isRecord(table)) malformed(`table ${index + 1} is not an object`);
			addTable(table.name, table.rows, index);
		}
	} else {
		throw new Error('The backup manifest has no table data.');
	}

	if (!tables.has('notes')) {
		throw new Error('The backup does not contain a "notes" table.');
	}

	return {
		databaseName: typeof data.databaseName === 'string' ? data.databaseName : 'myNotesDB',
		databaseVersion: typeof data.databaseVersion === 'number' ? data.databaseVersion : 1,
		tables
	};
}
