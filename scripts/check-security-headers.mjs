import { readFile } from 'node:fs/promises';

const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));

const headers = new Map();
for (const rule of config.headers ?? []) {
	if (rule.source !== '/(.*)') continue;
	for (const { key, value } of rule.headers ?? []) {
		headers.set(key.toLowerCase(), value);
	}
}

if (headers.size === 0) {
	throw new Error('vercel.json must configure security headers for "/(.*)".');
}

const required = {
	'x-frame-options': 'DENY',
	'x-content-type-options': 'nosniff',
	'referrer-policy': 'no-referrer',
	'cross-origin-opener-policy': 'same-origin',
	'cross-origin-resource-policy': 'same-origin'
};

for (const [name, expected] of Object.entries(required)) {
	const actual = headers.get(name);
	if (actual !== expected) {
		throw new Error(
			`vercel.json must set ${name} to "${expected}" (found "${actual ?? 'nothing'}").`
		);
	}
}

// SvelteKit drops frame-ancestors from the <meta> CSP, so it must be enforced with a header.
const csp = headers.get('content-security-policy');
if (!csp?.includes("frame-ancestors 'none'")) {
	throw new Error(
		'vercel.json must set a Content-Security-Policy header containing "frame-ancestors \'none\'".'
	);
}

const permissions = headers.get('permissions-policy');
for (const feature of ['camera', 'microphone', 'geolocation']) {
	if (!permissions?.includes(`${feature}=()`)) {
		throw new Error(`vercel.json Permissions-Policy must disable ${feature}.`);
	}
}

console.log('Security header check passed.');
