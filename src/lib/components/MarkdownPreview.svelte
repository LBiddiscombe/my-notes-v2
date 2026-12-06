<script lang="ts">
	import { tick } from 'svelte';
	import { marked } from 'marked';
	import { formatFileSize, getAttachmentByPath, resolveAttachmentUrl } from '#lib/db/attachments';
	import { mermaidHelper } from '#lib/editor/extensions/wysiwygMarkdown/widgets/mermaidHelper';
	import { toggleTaskAtIndex } from '#lib/utils/markdown';
	import { replaceAttachmentImageWidth } from '#lib/utils/markdownImages';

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

	function resizeImage(image: HTMLImageElement, path: string) {
		const wrapper = document.createElement('span');
		wrapper.className = 'attachment-image group relative inline-block max-w-full';
		image.replaceWith(wrapper);
		wrapper.appendChild(image);

		const handle = document.createElement('button');
		handle.type = 'button';
		handle.className = 'attachment-resize';
		handle.setAttribute('aria-label', 'Resize image');
		wrapper.appendChild(handle);

		let resizing = false;
		let startX = 0;
		let startWidth = 0;

		handle.addEventListener('pointerdown', (event) => {
			event.preventDefault();
			event.stopPropagation();
			resizing = true;
			startX = event.clientX;
			startWidth = image.getBoundingClientRect().width;
			handle.setPointerCapture(event.pointerId);
		});

		handle.addEventListener('pointermove', (event) => {
			if (!resizing) return;
			event.preventDefault();
			event.stopPropagation();
			const width = Math.max(120, Math.min(1400, Math.round(startWidth + event.clientX - startX)));
			image.style.width = `${width}px`;
		});

		handle.addEventListener('pointerup', (event) => {
			if (!resizing) return;
			resizing = false;
			event.preventDefault();
			event.stopPropagation();
			if (handle.hasPointerCapture(event.pointerId)) {
				handle.releasePointerCapture(event.pointerId);
			}
			commitImageWidth(path, Math.round(image.getBoundingClientRect().width), image.alt);
		});

		handle.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
		});
	}

	function commitImageWidth(path: string, width: number, alt: string) {
		const next = replaceAttachmentImageWidth(markdown, path, width, alt);
		if (next !== markdown) onchange?.(next);
	}

	function decorateFileLink(link: HTMLAnchorElement, path: string) {
		const fallbackName = path.split('/').pop() ?? 'attachment';
		link.classList.add(
			'attachment-file',
			'not-prose',
			'mt-2',
			'inline-flex',
			'max-w-full',
			'items-center',
			'gap-3',
			'rounded-xl',
			'border',
			'border-stone-200',
			'bg-white/70',
			'px-3',
			'py-2',
			'no-underline',
			'transition',
			'hover:border-stone-300',
			'hover:bg-white',
			'dark:border-stone-800',
			'dark:bg-stone-900/50',
			'dark:hover:border-stone-700',
			'dark:hover:bg-stone-900'
		);

		void getAttachmentByPath(path).then(async (attachment) => {
			link.replaceChildren();

			if (!attachment) {
				link.classList.add(
					'border-red-200',
					'bg-red-50/70',
					'dark:border-red-900/70',
					'dark:bg-red-950/30'
				);
				const name = document.createElement('span');
				name.className = 'text-sm text-red-700 dark:text-red-300';
				name.textContent = `Missing attachment · ${fallbackName}`;
				link.append(name);
				return;
			}

			const extension = attachment.filename.split('.').pop()?.toUpperCase().slice(0, 4) ?? 'FILE';
			const icon = document.createElement('span');
			icon.className =
				'grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-stone-100 text-[9px] font-semibold tracking-wide text-stone-500 dark:bg-stone-800 dark:text-stone-400';
			icon.textContent = extension;

			const body = document.createElement('span');
			body.className = 'flex min-w-0 flex-col text-left';
			const name = document.createElement('span');
			name.className = 'truncate text-sm font-medium text-stone-700 dark:text-stone-200';
			name.textContent = attachment.filename;
			const meta = document.createElement('span');
			meta.className = 'text-[11px] text-stone-400 dark:text-stone-500';
			meta.textContent = `${attachment.mime} · ${formatFileSize(attachment.size)}`;
			body.append(name, meta);
			link.append(icon, body);

			const url = await resolveAttachmentUrl(path);
			if (url) {
				link.href = url;
				link.target = '_blank';
				link.rel = 'noopener noreferrer';
			}
		});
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
			resizeImage(image, path);
			void resolveAttachmentUrl(path).then((url) => {
				if (url) image.src = url;
			});
		}

		for (const link of container.querySelectorAll<HTMLAnchorElement>('a[href^="attachments/"]')) {
			const path = link.getAttribute('href');
			if (path) decorateFileLink(link, path);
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

		if (container) container.dataset.previewReady = 'false';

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
				ADD_ATTR: ['checked', 'disabled', 'type', 'data-attachment-src', 'width']
			});

			void tick().then(() => {
				if (cancelled) return;
				decorate(source);
				if (container) container.dataset.previewReady = 'true';
			});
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
