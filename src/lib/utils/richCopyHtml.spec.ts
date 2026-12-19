import { describe, expect, it } from 'vitest';
import {
	cleanRenderedHtml,
	decodeEntities,
	htmlToPlainText,
	type RichCopyDeps
} from './richCopyHtml';

function deps(overrides: Partial<RichCopyDeps> = {}): RichCopyDeps {
	return {
		resolveImageDataUrl: () => Promise.resolve(undefined),
		renderMermaidDataUrl: () => Promise.resolve(undefined),
		...overrides
	};
}

describe('cleanRenderedHtml', () => {
	it('strips app classes, syntax spans and blank-line spacers', async () => {
		const html =
			'<p class="md-para">Hello <span class="tok-keyword">world</span> ' +
			'<mark class="md-mark">mark</mark> <span class="md-task-date" data-task-date="due" title="2026-01-01">Due Jan 1</span></p>' +
			'<div class="md-blank"></div>' +
			'<pre><code class="language-js"><span class="tok-keyword">const</span> x = 1;</code></pre>';
		const result = await cleanRenderedHtml(html, deps());
		expect(result).toContain('<p>Hello world <mark>mark</mark> Due Jan 1</p>');
		expect(result).toContain('<pre><code>const x = 1;</code></pre>');
		expect(result).not.toContain('class=');
		expect(result).not.toContain('md-blank');
	});

	it('replaces task checkboxes with visible glyphs and hides the list bullet', async () => {
		const html =
			'<ul><li><input checked="" disabled="" type="checkbox">done</li>' +
			'<li><input disabled="" type="checkbox">open</li></ul>';
		const result = await cleanRenderedHtml(html, deps());
		expect(result).toBe(
			'<ul><li style="list-style-type:none">☑ done</li><li style="list-style-type:none">☐ open</li></ul>'
		);
	});

	it('unwraps internal links, keeps external links and shows attachment filenames', async () => {
		const html =
			'<p><a href="/notes/other" class="md-link">Other Note</a> ' +
			'<a href="https://example.com/a?b=1&amp;c=2" class="md-link">External</a> ' +
			'<a href="attachments/abc/report%20final.pdf">Label</a></p>';
		const result = await cleanRenderedHtml(html, deps());
		expect(result).toContain('Other Note ');
		expect(result).not.toContain('/notes/other');
		expect(result).toContain('<a href="https://example.com/a?b=1&amp;c=2">External</a>');
		expect(result).toContain('report final.pdf');
		expect(result).not.toContain('attachments/abc');
	});

	it('embeds attachment images as data URLs and falls back to alt text when missing', async () => {
		const html =
			'<p><img src="attachments/id/pic.png?w=50" alt="A picture">' +
			'<img src="https://example.com/remote.png" alt="Remote"></p>';
		const result = await cleanRenderedHtml(
			html,
			deps({
				resolveImageDataUrl: (path) =>
					Promise.resolve(
						path === 'attachments/id/pic.png' ? 'data:image/png;base64,AAA' : undefined
					)
			})
		);
		expect(result).toContain('<img src="data:image/png;base64,AAA" alt="A picture">');
		expect(result).toContain('<img src="https://example.com/remote.png" alt="Remote">');

		const missing = await cleanRenderedHtml(
			'<p><img src="attachments/missing/pic.png" alt="Missing picture"></p>',
			deps()
		);
		expect(missing).toBe('<p>Missing picture</p>');
	});

	it('replaces mermaid blocks with images and falls back to a code block', async () => {
		const html = '<pre><code class="language-mermaid">graph TD;\n A--&gt;B;</code></pre>';
		const rendered = await cleanRenderedHtml(
			html,
			deps({ renderMermaidDataUrl: () => Promise.resolve('data:image/svg+xml;base64,SVG') })
		);
		expect(rendered).toBe('<img src="data:image/svg+xml;base64,SVG" alt="Mermaid diagram">');

		const fallback = await cleanRenderedHtml(
			html,
			deps({ renderMermaidDataUrl: () => Promise.resolve(undefined) })
		);
		expect(fallback).toBe('<pre><code>graph TD;\n A--&gt;B;</code></pre>');

		const attributed = await cleanRenderedHtml(
			'<pre data-mermaid-info="mermaid {w=25 a=right}"><code class="language-mermaid">graph TD;\n A--&gt;B;</code></pre>',
			deps({ renderMermaidDataUrl: () => Promise.resolve('data:image/svg+xml;base64,SVG') })
		);
		expect(attributed).toBe('<img src="data:image/svg+xml;base64,SVG" alt="Mermaid diagram">');
	});
});

describe('htmlToPlainText', () => {
	it('renders readable text without Markdown syntax or classes', () => {
		const html =
			'<h1>Title</h1><p>Hello <strong>bold</strong> and <mark>mark</mark>.</p>' +
			'<ul><li>one</li><li>two</li></ul>' +
			'<ul><li style="list-style-type:none">☐ open task</li></ul>' +
			'<p><a href="https://example.com">link</a> &amp; more</p>';
		const text = htmlToPlainText(html);
		expect(text).toBe(
			'Title\n\nHello bold and mark.\n\n• one\n• two\n\n☐ open task\n\nlink & more'
		);
	});

	it('decodes named and numeric entities', () => {
		expect(decodeEntities('&lt;a&gt; &#39;quoted&#39; &#x2014; &amp;')).toBe("<a> 'quoted' — &");
	});
});
