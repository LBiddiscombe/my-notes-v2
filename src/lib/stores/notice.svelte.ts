import { browser } from '$app/env';

type NoticeAction = () => void | Promise<void>;

export const noticeState = $state<{
	message: string;
	actionLabel: string;
	action: NoticeAction | undefined;
}>({
	message: '',
	actionLabel: '',
	action: undefined
});

let timer: ReturnType<typeof setTimeout> | undefined;

export function showNotice(
	message: string,
	actionLabel = '',
	action?: NoticeAction,
	timeout = 8000
) {
	noticeState.message = message;
	noticeState.actionLabel = actionLabel;
	noticeState.action = action;

	clearTimeout(timer);
	if (browser) {
		timer = setTimeout(clearNotice, timeout);
	}
}

export function clearNotice() {
	clearTimeout(timer);
	noticeState.message = '';
	noticeState.actionLabel = '';
	noticeState.action = undefined;
}
