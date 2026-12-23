// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
	convertClipboardHtml,
	convertPreparedClipboardHtml,
	normalizeClipboardMarkdown,
	prepareClipboardHtml
} from './clipboardHtml';

describe('clipboard HTML → Markdown', () => {
	it('converts headings, emphasis, sub/sup, highlight and inline code', async () => {
		const result = await convertClipboardHtml(
			`<h1>Title</h1>
			<p><strong>Bold</strong> and <em>italic</em> and <s>gone</s> and <mark>hi</mark>
			and H<sub>2</sub>O and x<sup>2</sup> and <code>a *b*</code></p>`
		);
		expect(result?.markdown).toBe(
			'# Title\n\n**Bold** and *italic* and ~~gone~~ and ==hi== and H~2~O and x^2^ and `a *b*`'
		);
	});

	it('handles Google Docs wrappers, style-based emphasis and paragraph-wrapped list items', async () => {
		const result = await convertClipboardHtml(
			`<b id="docs-internal-guid-1" style="font-weight:normal">
				<h1 dir="ltr"><span style="font-weight:700">Doc title</span></h1>
				<p dir="ltr"><span style="font-weight:700">Bold</span><span> and </span><span style="font-style:italic">italic</span><span style="text-decoration:line-through"> strike</span><span style="background-color:#ff0"> mark</span></p>
				<ul>
					<li dir="ltr"><p dir="ltr"><span>One</span></p></li>
					<li dir="ltr"><p dir="ltr"><span>Two</span></p></li>
				</ul>
			</b>`
		);
		expect(result?.markdown).toBe(
			'# Doc title\n\n**Bold** and *italic* ~~strike~~ ==mark==\n\n- One\n- Two'
		);
	});

	it('strips Word comments, o:p and normalises NBSP', async () => {
		const result = await convertClipboardHtml(
			`<!--[if gte mso 9]><xml><o:DocumentProperties/></xml><![endif]-->
			<p class="MsoNormal"><b style="mso-bidi-font-weight:normal">Hello</b>&nbsp;world<o:p></o:p></p>
			<p class="MsoNormal">Next</p>`
		);
		expect(result?.markdown).toBe('**Hello** world\n\nNext');
	});

	it('converts nested lists and task checkboxes', async () => {
		const result = await convertClipboardHtml(
			'<ul><li><input type="checkbox" checked> Done</li><li><input type="checkbox"> Open<ul><li>Nested</li></ul></li></ul>'
		);
		expect(result?.markdown).toBe('- [x] Done\n- [ ] Open\n    - Nested');
	});

	it('preserves surrounding prose when converting tables', async () => {
		const result = await convertClipboardHtml(
			`<p>Before</p>
			<table><tbody><tr><th>Name</th><th>Score</th></tr><tr><td>Ada</td><td>42</td></tr></tbody></table>
			<p>After</p>`
		);
		const markdown = result?.markdown ?? '';
		expect(markdown).toContain('Before');
		expect(markdown).toContain('| Name | Score |\n| :-- | :-- |\n| Ada | 42 |');
		expect(markdown).toContain('After');
		expect(markdown.indexOf('Before')).toBeLessThan(markdown.indexOf('| Name'));
		expect(markdown.indexOf('| Name')).toBeLessThan(markdown.indexOf('After'));
	});

	it('unwraps a one-cell layout table', async () => {
		const result = await convertClipboardHtml(
			'<table><tbody><tr><td><p><strong>Inside</strong> layout</p></td></tr></tbody></table>'
		);
		expect(result?.markdown).toBe('**Inside** layout');
	});

	it('keeps only safe absolute, app-internal and fragment links', async () => {
		const result = await convertClipboardHtml(
			`<p>
				<a href="https://example.com/a?b=1">Site</a>
				<a href="mailto:me@example.com">Mail</a>
				<a href="/notes/my-note">Note</a>
				<a href="/journal/2026-12-04">Day</a>
				<a href="#top">Top</a>
				<a href="relative/path">Rel</a>
				<a href="javascript:alert(1)">Bad</a>
				<a href="//example.com/x">Protocol</a>
			</p>`
		);
		expect(result?.markdown).toBe(
			'[Site](https://example.com/a?b=1) [Mail](mailto:me@example.com) [Note](/notes/my-note) [Day](/journal/2026-12-04) [Top](#top) Rel Bad Protocol'
		);
	});

	it('imports embedded images through the saver and falls back when saving fails', async () => {
		const saveImage = vi.fn((dataUrl: string, alt: string) =>
			Promise.resolve(alt === 'Broken' ? undefined : `attachments/abc/${alt.toLowerCase()}.png`)
		);
		const result = await convertClipboardHtml(
			`<p>Pic <img src="data:image/png;base64,AAAA" alt="Chart"> and
			<img src="data:image/png;base64,BBBB" alt="Broken"></p>`,
			{},
			{ saveImage }
		);
		expect(saveImage).toHaveBeenCalledTimes(2);
		expect(result?.markdown).toBe('Pic ![Chart](attachments/abc/chart.png) and Broken');
		expect(result?.failedImages).toBe(1);
		expect(result?.savedImages).toBe(1);
	});

	it('deduplicates identical embedded image sources within one paste', async () => {
		const saveImage = vi.fn(() => Promise.resolve('attachments/abc/pic.png'));
		const result = await convertClipboardHtml(
			'<p><img src="data:image/png;base64,AAAA" alt="One"><img src="data:image/png;base64,AAAA" alt="Two"></p>',
			{},
			{ saveImage }
		);
		expect(saveImage).toHaveBeenCalledTimes(1);
		expect(result?.markdown).toBe('![One](attachments/abc/pic.png)![Two](attachments/abc/pic.png)');
	});

	it('drops remote images with alt text or enclosing-link fallback and never fetches them', async () => {
		const saveImage = vi.fn();
		const result = await convertClipboardHtml(
			`<p><img src="https://cdn.example/a.png" alt="Plain"> 
			<a href="https://example.com/page"><img src="https://cdn.example/b.png" alt="Linked"></a>
			<a href="https://example.com/page2"><img src="https://cdn.example/c.png"></a>
			<img src="https://cdn.example/pixel.png"></p>`,
			{},
			{ saveImage }
		);
		expect(saveImage).not.toHaveBeenCalled();
		expect(result?.markdown).toBe(
			'Plain [Linked](https://example.com/page) [https://cdn.example/c.png](https://example.com/page2)'
		);
	});

	it('wraps a surviving embedded image in its enclosing link', async () => {
		const result = await convertClipboardHtml(
			'<a href="https://example.com"><img src="data:image/png;base64,AAAA" alt="Chart"></a>',
			{},
			{ saveImage: () => Promise.resolve('attachments/abc/chart.png') }
		);
		expect(result?.markdown).toBe('[![Chart](attachments/abc/chart.png)](https://example.com)');
	});

	it('preserves fenced code language and literal whitespace', async () => {
		const result = await convertClipboardHtml(
			`<pre class="code"><code class="language-js"><span class="k">const</span> x = 1;
  y();</code></pre>`
		);
		expect(result?.markdown).toBe('```js\nconst x = 1;\n  y();\n```');
	});

	it('normalises prose whitespace while preserving code', async () => {
		const result = await convertClipboardHtml(
			`<div>One&nbsp;&nbsp;two<br>three</div>
			<div><br></div>
			<div><br></div>
			<p>Four</p>
			<pre><code>line   one

line   two</code></pre>`
		);
		expect(result?.markdown).toBe('One two\nthree\n\nFour\n\n```\nline   one\n\nline   two\n```');
	});

	it('removes scripts, styles, hidden nodes, embeds and unsafe attributes', async () => {
		const result = await convertClipboardHtml(
			`<p onclick="alert(1)">Visible</p>
			<script>alert(1)</script>
			<style>p { color: red; }</style>
			<div hidden>Hidden</div>
			<div aria-hidden="true">Also hidden</div>
			<div style="display:none">Display hidden</div>
			<iframe src="https://example.com"></iframe>
			<video src="movie.mp4">fallback video</video>
			<img src="x" onerror="alert(1)" alt="">`
		);
		expect(result?.markdown).toBe('Visible');
	});

	it('does not turn layout background styles into highlight markers', async () => {
		const result = await convertClipboardHtml(
			`<div style="background-color: rgb(245, 245, 245)">
				<section style="background:#f5f5f5"><p>First</p><p>Second</p></section>
				<p>Inline <span style="background-color:#ff0">highlighted</span> text.</p>
			</div>`
		);
		expect(result?.markdown).toBe('First\n\nSecond\n\nInline ==highlighted== text.');
	});

	it('drops a mark tag that wraps block content instead of leaving bare == lines', async () => {
		const result = await convertClipboardHtml('<mark><p>One</p><p>Two</p></mark>');
		expect(result?.markdown).toBe('One\n\nTwo');
	});

	it('respects inline style overrides on semantic tags', async () => {
		const result = await convertClipboardHtml(
			'<p><b style="font-weight:normal">Not bold</b> <strong style="font-weight:400">Also not</strong> <i style="font-style:normal">Not italic</i></p>'
		);
		expect(result?.markdown).toBe('Not bold Also not Not italic');
	});
});

describe('meaningful HTML detection', () => {
	it('rejects boilerplate wrappers so literal Markdown stays literal', () => {
		const prepared = prepareClipboardHtml('<span><div>**not bold**</div></span>', {
			plainText: '**not bold**'
		});
		expect(prepared?.meaningful).toBe(false);
	});

	it('rejects plain paragraph HTML when plain text has the same line breaks', () => {
		const prepared = prepareClipboardHtml('<div>hello</div><div>world</div>', {
			plainText: 'hello\nworld'
		});
		expect(prepared?.meaningful).toBe(false);
	});

	it('accepts paragraph structure lost by the plain-text flavour', () => {
		const prepared = prepareClipboardHtml('<div>hello</div><div>world</div>', {
			plainText: 'helloworld'
		});
		expect(prepared?.meaningful).toBe(true);
	});

	it('accepts rich structure and embedded images', () => {
		expect(
			prepareClipboardHtml('<p><strong>bold</strong></p>', { plainText: 'bold' })?.meaningful
		).toBe(true);
		expect(
			prepareClipboardHtml('<table><tr><td>a</td><td>b</td></tr></table>', {
				plainText: 'a\tb'
			})?.meaningful
		).toBe(true);
		expect(prepareClipboardHtml('<img src="data:image/png;base64,AAAA">', {})?.meaningful).toBe(
			true
		);
	});

	it('lets a clipboard image file win over a lone remote image', () => {
		const prepared = prepareClipboardHtml('<img src="https://cdn.example/a.png" alt="Preview">', {
			plainText: '',
			hasImageFile: true
		});
		expect(prepared?.meaningful).toBe(false);

		const noFile = prepareClipboardHtml('<img src="https://cdn.example/a.png" alt="Preview">', {
			plainText: 'https://cdn.example/a.png',
			hasImageFile: false
		});
		expect(noFile?.meaningful).toBe(true);
	});

	it('does not run image resolution twice when converting a prepared document', async () => {
		const prepared = prepareClipboardHtml('<p><strong>Hi</strong></p>');
		expect(prepared).not.toBeNull();
		const result = await convertPreparedClipboardHtml(prepared!);
		expect(result.markdown).toBe('**Hi**');
	});
});

describe('normalizeClipboardMarkdown', () => {
	it('collapses excess blank lines outside code and keeps code literal', () => {
		expect(normalizeClipboardMarkdown('Before\n\n\n\nAfter  \n\n')).toBe('Before\n\nAfter');
		expect(normalizeClipboardMarkdown('```\ncode  \n\n\n\nmore\n```')).toBe(
			'```\ncode  \n\n\n\nmore\n```'
		);
	});
});
