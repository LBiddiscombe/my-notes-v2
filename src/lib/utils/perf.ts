import { browser } from '$app/env';

/**
 * Dev-only, opt-in performance marks.
 *
 * Enable with `?perf=1` on any URL. Disabled by default and compiled out of
 * production builds, so normal use pays nothing.
 */
const enabled =
	browser && import.meta.env.DEV && new URLSearchParams(window.location.search).has('perf');

let sequence = 0;

/** Starts a timed region. Returns a token to pass to `perfEnd`. */
export function perfStart(name: string): string | undefined {
	if (!enabled) return undefined;

	const id = `${name}:${sequence++}`;
	performance.mark(`${id}:start`);
	return id;
}

/** Ends a timed region and records a measure under the logical name. */
export function perfEnd(name: string, id: string | undefined): void {
	if (!enabled || !id) return;

	performance.mark(`${id}:end`);
	performance.measure(name, `${id}:start`, `${id}:end`);
}

/** A plain mark, useful for boot and route boundaries. */
export function perfMark(name: string): void {
	if (enabled) performance.mark(name);
}
