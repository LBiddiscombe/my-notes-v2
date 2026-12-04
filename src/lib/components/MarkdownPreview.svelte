<script lang="ts">
	import { tick } from 'svelte';
	import { marked } from 'marked';
	import { resolveAttachmentUrl } from '#lib/db/attachments';
	import { mermaidHelper } from '#lib/editor/extensions/wysiwygMarkdown/widgets/mermaidHelper';
	import { toggleTaskAtIndex } from '#lib/utils/markdown';

	interface Props {
		markdown: string;
		onchange?: (value: string) => void;
	}

	let { markdown, onchange }: Props = $props();

	let container: HTMLDivElement;
	let html = $state('');

	const TRANSPARENT_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
	const TASK_LINE_RE = /^(\s*)([-*]) \[([ xX])\]/;

	let purifyPromise: Promise<typeof import('dompurify').default> | undefined;

	function getPurify() {
		purifyPromise ??= import('dompurify').then((module) => module.default);
		return purifyPromise;
	}

	function decorate(source: string) {
		if (!container) return;

		for (const codeBlock of container.querySelectorAll<HTMLElement>(
			'pre > code.language-mermaid'
		)) {
			const pre = codeBlock.parentElement;
			if (!pre) continue;
			const diagram = mermaidHelper.text2SVG(codeBlock.textContent ?? '');
			diagram.classList.add('mermaid-preview');
			pre.replaceWith(diagram);
		}

		const inputs = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
		let taskIndex = 0;

		for (const line of source.split('\n')) {
			if (!TASK_LINE_RE.test(line)) continue;
			const input = inputs[taskIndex];
			if (input) {
				input.dataset.taskIndex = String(taskIndex);
				input.disabled = false;
				input.classList.add('cursor-pointer');
			}
			taskIndex += 1;
		}

		for (const image of container.querySelectorAll<HTMLImageElement>('img[data-attachment-src]')) {
			const path = image.dataset.attachmentSrc;
			if (!path) continue;
			void resolveAttachmentUrl(path).then((url) => {
				if (url) image.src = url;
			});
		}

		for (const link of container.querySelectorAll<HTMLAnchorElement>('a[href]')) {
			const href = link.getAttribute('href') ?? '';
			if (/^https?:/i.test(href)) {
				link.target = '_blank';
				link.rel = 'noopener noreferrer';
			}
		}
	}

	$effect(() => {
		const source = markdown;
		let cancelled = false;

		void getPurify().then((purify) => {
			if (cancelled) return;

			const rendered = marked.parse(source) as string;
			const prepared = rendered.replace(
				/<img([^>]*?)src="(attachments\/[^"]+)"([^>]*?)>/g,
				(_match, before: string, path: string, after: string) =>
					`<img${before}src="${TRANSPARENT_GIF}" data-attachment-src="${path}"${after}>`
			);

			html = purify.sanitize(prepared, {
				ADD_TAGS: ['input'],
				ADD_ATTR: ['checked', 'disabled', 'type', 'data-attachment-src']
			});

			void tick().then(() => decorate(source));
		});

		return () => {
			cancelled = true;
		};
	});

	function handleClick(event: MouseEvent) {
		const target = event.target as HTMLElement | null;
		const input = target?.closest<HTMLInputElement>('input[type="checkbox"]');
		if (!input?.dataset.taskIndex) return;

		event.preventDefault();
		event.stopPropagation();
		onchange?.(toggleTaskAtIndex(markdown, Number(input.dataset.taskIndex)));
	}
</script>

<div
	bind:this={container}
	class="mx-auto prose max-w-[52rem] px-4 pb-8 font-serif text-[17px] leading-7 prose-stone dark:prose-invert prose-headings:font-sans prose-headings:tracking-tight prose-a:text-blue-600 prose-pre:bg-stone-900 prose-pre:text-stone-100"
	onclick={handleClick}
	role="presentation"
>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html html}
</div>
