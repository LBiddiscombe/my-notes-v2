import { self } from '$app/service-worker';
import { dev, version } from '$app/env';
import { assets, immutable, prerendered } from '$app/manifest';
import { resolve } from '$app/paths';

const CACHE_PREFIX = 'my-notes-v2';
const CACHE_NAME = `${CACHE_PREFIX}-${version}`;

function toUrl(path: string): string {
	return new URL(path, self.location.origin).href;
}

/**
 * Everything needed for a cold offline start. `immutable` is empty in development, where
 * runtime caching fills the gap after the first controlled load.
 */
const FALLBACK_URLS = [resolve('/'), new URL('index.html', self.registration.scope).pathname];

const PRECACHE_URLS = Array.from(
	new Set([
		...immutable.map((entry) => resolve(entry.path)),
		...assets.map((entry) => resolve(entry.path)),
		...prerendered.map((entry) => resolve(entry.path)),
		...FALLBACK_URLS
	])
);

self.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE_NAME);
			await Promise.all(
				PRECACHE_URLS.map(async (path) => {
					const url = toUrl(path);
					try {
						const response = await fetch(new Request(url, { cache: 'reload' }));
						if (response.ok) await cache.put(url, response);
					} catch {
						// Optional files (such as the index.html fallback in dev) must not block install.
					}
				})
			);
		})()
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(
				keys
					.filter((key) => key.startsWith(`${CACHE_PREFIX}-`) && key !== CACHE_NAME)
					.map((key) => caches.delete(key))
			);
			await self.clients.claim();
		})()
	);
});

async function networkFirstNavigation(request: Request): Promise<Response> {
	const cache = await caches.open(CACHE_NAME);

	try {
		const response = await fetch(request);
		if (response.ok) await cache.put(request, response.clone());
		return response;
	} catch {
		return (
			(await cache.match(request, { ignoreVary: true })) ||
			(await cache.match(toUrl(resolve('/')), { ignoreVary: true })) ||
			(await cache.match(toUrl(FALLBACK_URLS[1]), { ignoreVary: true })) ||
			new Response('You are offline and this page has not been cached yet.', {
				status: 503,
				headers: { 'Content-Type': 'text/plain; charset=utf-8' }
			})
		);
	}
}

async function networkFirst(request: Request): Promise<Response> {
	const cache = await caches.open(CACHE_NAME);

	try {
		const response = await fetch(request);
		if (response.ok && response.type === 'basic') {
			await cache.put(request, response.clone());
		}
		return response;
	} catch {
		const cached = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
		return cached || Response.error();
	}
}

async function cacheFirst(request: Request): Promise<Response> {
	const cache = await caches.open(CACHE_NAME);
	const cached = await cache.match(request, { ignoreVary: true });
	if (cached) return cached;

	const response = await fetch(request);
	if (response.ok && response.type === 'basic') {
		await cache.put(request, response.clone());
	}
	return response;
}

self.addEventListener('fetch', (event) => {
	const request = event.request;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;

	if (request.mode === 'navigate') {
		event.respondWith(networkFirstNavigation(request));
		return;
	}

	if (url.pathname.endsWith('/version.json')) {
		event.respondWith(networkFirst(request));
		return;
	}

	event.respondWith(dev ? networkFirst(request) : cacheFirst(request));
});

self.addEventListener('message', (event) => {
	const data = event.data as { type?: string } | undefined;
	if (data?.type === 'SKIP_WAITING') {
		void self.skipWaiting();
	}
});
