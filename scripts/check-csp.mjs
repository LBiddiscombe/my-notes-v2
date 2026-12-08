import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../build/index.html', import.meta.url), 'utf8');

const meta = html.match(/<meta http-equiv="content-security-policy" content="([^"]+)"/i);
if (!meta) {
	throw new Error('The production build is missing its Content-Security-Policy meta tag.');
}

const csp = meta[1];
const required = [
	"default-src 'self'",
	"script-src 'self'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' blob: data:",
	"frame-src 'none'",
	"script-src-attr 'none'",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self'"
];

for (const directive of required) {
	if (!csp.includes(directive)) {
		throw new Error(`The production CSP is missing "${directive}".`);
	}
}

if (/script-src[^;]*'unsafe-inline'/.test(csp)) {
	throw new Error("The production CSP must not allow 'unsafe-inline' scripts.");
}

if (csp.includes("'unsafe-eval'")) {
	throw new Error("The production CSP must not allow 'unsafe-eval'.");
}

if (!html.includes('<script src="/theme-init.js"></script>')) {
	throw new Error('The theme bootstrap must load from /theme-init.js.');
}

if (/<script>\s*\(\(\) => \{[\s\S]*?my-notes-theme/.test(html)) {
	throw new Error('The theme bootstrap must not be inline.');
}

console.log('CSP check passed.');
