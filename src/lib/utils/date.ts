export function todayISO(date = new Date()): string {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

/** Coerces a Date, timestamp or date string, returning undefined when it cannot be parsed. */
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

export function parseJournalDate(iso: string): Date {
	const [year, month, day] = iso.split('-').map(Number);
	return new Date(year, month - 1, day);
}

export function shiftISODate(iso: string, days: number): string {
	const date = parseJournalDate(iso);
	date.setDate(date.getDate() + days);
	return todayISO(date);
}

export function isValidJournalDate(iso: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
	const date = parseJournalDate(iso);
	return !Number.isNaN(date.getTime()) && todayISO(date) === iso;
}

const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

/** A compact date such as `12 Dec`, matching the Tasks view badges. */
export function formatShortDate(iso: string): string {
	return shortDate.format(parseJournalDate(iso));
}

export function formatJournalDate(iso: string): string {
	const date = parseJournalDate(iso);
	return new Intl.DateTimeFormat(undefined, {
		weekday: 'long',
		day: 'numeric',
		month: 'long',
		year: 'numeric'
	}).format(date);
}

export function eachISODate(start: string, end: string): string[] {
	const dates: string[] = [];
	let current = start;
	while (current <= end) {
		dates.push(current);
		current = shiftISODate(current, 1);
	}
	return dates;
}
