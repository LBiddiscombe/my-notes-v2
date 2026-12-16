import { browser } from '$app/env';
import { liveQuery } from 'dexie';
import { db } from '#lib/db/db';
import type { Attachment } from '#lib/types';

interface AttachmentsState {
	attachments: Attachment[];
	loading: boolean;
	error?: string;
}

let state = $state.raw<AttachmentsState>({
	attachments: [],
	loading: true
});

export const attachmentsStore = {
	get attachments() {
		return state.attachments;
	},
	get loading() {
		return state.loading;
	},
	get error() {
		return state.error;
	}
};

let stopActive: (() => void) | undefined;

/** Subscribes to stored Attachments for the lifetime of the Attachments route. */
export function startAttachments(): () => void {
	if (!browser) return () => {};

	stopActive?.();

	let active = true;
	const subscription = liveQuery(() => db.attachments.toArray()).subscribe({
		next: (attachments) => {
			if (!active) return;
			state = { attachments, loading: false, error: undefined };
		},
		error: (error) => {
			if (!active) return;
			state = { attachments: [], loading: false, error: String(error) };
		}
	});

	const stop = () => {
		if (!active) return;
		active = false;
		subscription.unsubscribe();
		state = { attachments: [], loading: true, error: undefined };
		if (stopActive === stop) stopActive = undefined;
	};

	stopActive = stop;
	return stop;
}
