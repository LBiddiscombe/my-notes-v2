const DAY_MS = 24 * 60 * 60 * 1000;

/** Parses YYYY-MM-DD at UTC midnight. */
export function parseISODate(iso) {
	const [year, month, day] = iso.split('-').map(Number);
	return Date.UTC(year, month - 1, day);
}

/** Formats a whole-day number as YYYY-MM-DD. */
export function isoFromDay(day) {
	return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function dayNumber(iso) {
	return parseISODate(iso) / DAY_MS;
}

export function addDays(iso, days) {
	return isoFromDay(dayNumber(iso) + days);
}

export function timestamp(iso, hour = 9, minute = 0) {
	const hh = String(hour).padStart(2, '0');
	const mm = String(minute).padStart(2, '0');
	return new Date(`${iso}T${hh}:${mm}:00.000Z`);
}

export function isWeekend(iso) {
	const day = new Date(`${iso}T12:00:00.000Z`).getUTCDay();
	return day === 0 || day === 6;
}

/** Returns a UTC date string for a Date. */
export function isoFromDate(date) {
	return date.toISOString().slice(0, 10);
}
