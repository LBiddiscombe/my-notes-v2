import { expect, test } from '@playwright/test';

interface WebManifest {
	name: string;
	short_name: string;
	start_url: string;
	display: string;
	theme_color: string;
	icons: Array<{ src: string; sizes: string; type: string }>;
}

test('the web app manifest describes an installable app with icons', async ({ page, request }) => {
	await page.goto('/settings');

	await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
		'href',
		'/manifest.webmanifest'
	);
	await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
		'href',
		'/icons/apple-touch-icon.png'
	);

	const response = await request.get('/manifest.webmanifest');
	expect(response.ok()).toBe(true);

	const manifest = (await response.json()) as WebManifest;
	expect(manifest.name).toBe('My Notes');
	expect(manifest.short_name).toBe('My Notes');
	expect(manifest.start_url).toBe('/');
	expect(manifest.display).toBe('standalone');
	expect(manifest.theme_color).toBe('#fafaf9');

	const icons = manifest.icons;
	expect(icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));

	for (const icon of icons) {
		const iconResponse = await request.get(icon.src);
		expect(iconResponse.ok(), icon.src).toBe(true);
		expect(iconResponse.headers()['content-type'], icon.src).toContain('image/png');
	}
});

test('the service worker serves the app shell and notes offline', async ({ page, context }) => {
	await page.goto('/notes');
	await expect(page.getByRole('heading', { name: 'All notes' })).toBeVisible();

	await expect
		.poll(
			() =>
				page.evaluate(async () => {
					if (!('serviceWorker' in navigator)) return false;
					const registration = await navigator.serviceWorker.ready;
					return registration.active?.state === 'activated';
				}),
			{ timeout: 15_000 }
		)
		.toBe(true);

	// Reload once online so the worker controls the page and caches the modules it serves.
	await page.reload();
	await expect(page.getByRole('heading', { name: 'All notes' })).toBeVisible();
	await page.waitForLoadState('networkidle');

	await expect
		.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
			timeout: 10_000
		})
		.toBe(true);

	await expect
		.poll(
			() =>
				page.evaluate(async () => {
					const names = await caches.keys();
					const name = names.find((key) => key.startsWith('my-notes-v2-'));
					if (!name) return 0;
					const cache = await caches.open(name);
					return (await cache.keys()).length;
				}),
			{ timeout: 15_000 }
		)
		.toBeGreaterThan(5);

	await context.setOffline(true);

	try {
		await page.reload();
		await expect(page.getByRole('heading', { name: 'All notes' })).toBeVisible();
		await expect(page.getByText('Welcome to My Notes').first()).toBeVisible();
	} finally {
		await context.setOffline(false);
	}
});

test('settings offers install guidance when no prompt is available', async ({ page }) => {
	await page.goto('/settings');

	await expect(page.getByText('Install app', { exact: true })).toBeVisible();

	const installButton = page.getByRole('button', { name: 'Install My Notes' });
	if ((await installButton.count()) > 0) {
		await expect(installButton).toBeVisible();
	} else {
		await expect(page.getByText(/Install app command|Add to Home Screen|Share menu/)).toBeVisible();
	}
});
