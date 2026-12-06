import { browser } from '$app/env';

interface BeforeInstallPromptEvent extends Event {
	readonly platforms: string[];
	readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
	prompt(): Promise<void>;
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

export const installState = $state<{
	ready: boolean;
	canInstall: boolean;
	installed: boolean;
	ios: boolean;
}>({
	ready: false,
	canInstall: false,
	installed: false,
	ios: false
});

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let started = false;

function isIos(): boolean {
	if (typeof navigator === 'undefined') return false;
	const ua = navigator.userAgent;
	return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
	if (typeof window === 'undefined') return false;
	const standalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
	const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
	return standalone || iosStandalone;
}

function syncInstalled() {
	installState.installed = isStandalone();
	if (installState.installed) {
		deferredPrompt = null;
		installState.canInstall = false;
	}
}

/** Captures the browser's deferred install prompt before the Settings page opens. */
export function startInstallPrompt() {
	if (started || !browser) return;
	started = true;

	installState.ios = isIos();
	syncInstalled();
	installState.ready = true;

	window.addEventListener('beforeinstallprompt', (event) => {
		event.preventDefault();
		deferredPrompt = event as BeforeInstallPromptEvent;
		installState.canInstall = true;
		installState.installed = false;
	});

	window.addEventListener('appinstalled', () => {
		deferredPrompt = null;
		installState.canInstall = false;
		installState.installed = true;
	});

	const displayMode = window.matchMedia?.('(display-mode: standalone)');
	displayMode?.addEventListener('change', syncInstalled);
}

export async function promptInstall(): Promise<InstallOutcome> {
	const event = deferredPrompt;
	if (!event) return 'unavailable';

	deferredPrompt = null;
	installState.canInstall = false;

	await event.prompt();
	const { outcome } = await event.userChoice;
	if (outcome === 'accepted') installState.installed = true;
	return outcome;
}
