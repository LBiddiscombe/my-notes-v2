import type { Note } from '#lib/types';
import { slugify } from '#lib/utils/slug';

export const MAX_NOTE_LINK_CANDIDATES = 40;

export interface NoteLinkCandidate {
	note: Note;
	title: string;
}

export interface NoteLinkPlan {
	candidates: NoteLinkCandidate[];
	/** The typed Title to create, or `undefined` when an existing Page Note matches. */
	createTitle?: string;
	/** Disable CodeMirror's label filter so a Slug-matched Note survives a different Title. */
	filter: boolean;
}

/**
 * Decide which Notes to offer for a `[[` query and whether to offer a new Page Note.
 *
 * A Slug match counts as the existing Page Note even when the typed Title has
 * punctuation or spacing differences (`Kitchen Sink!` links `Kitchen Sink`).
 */
export function planNoteLink(
	notes: Note[],
	query: string,
	titleOf: (note: Note) => string
): NoteLinkPlan {
	const trimmed = query.trim();
	if (!trimmed) return { candidates: [], filter: true };

	const lowerQuery = trimmed.toLowerCase();
	const titled = notes.map((note) => ({ note, title: titleOf(note) }));
	const matches = titled
		.filter(({ title }) => title.toLowerCase().includes(lowerQuery))
		.slice(0, MAX_NOTE_LINK_CANDIDATES);

	const exactTitle = titled.find(
		({ note, title }) => note.kind === 'page' && title.trim().toLowerCase() === lowerQuery
	);
	const typedSlug = slugify(trimmed);
	const slugMatch = titled.find(({ note }) => note.kind === 'page' && note.slug === typedSlug);
	const pinned = slugMatch ?? exactTitle;
	const candidates = pinned
		? [pinned, ...matches.filter((candidate) => candidate !== pinned)].slice(
				0,
				MAX_NOTE_LINK_CANDIDATES
			)
		: matches;

	return {
		candidates,
		createTitle: exactTitle || slugMatch ? undefined : trimmed,
		filter: !slugMatch
	};
}
