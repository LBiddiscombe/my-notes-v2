<script lang="ts">
	import { tick } from 'svelte';
	import { marked } from 'marked';
	import {
		attachmentPath,
		getAttachmentByPath,
		resolveAttachmentUrl,
		saveAttachment
	} from '#lib/db/attachments';
	import { mermaidHelper } from '#lib/editor/extensions/wysiwygMarkdown/widgets/mermaidHelper';
	import { createAttachmentFileCard, createBrokenAttachmentCard } from '#lib/utils/attachmentCards';
	import { isInlineImageMime } from '#lib/utils/attachmentTypes';
	import { attachImageResizeHandles } from '#lib/utils/imageResize';
	import { toggleTaskAtIndex } from '#lib/utils/markdown';
	import { replaceAttachmentImageSize, replaceAttachmentPath } from '#lib/utils/markdownImages';

	interface Props {
		markdown: string;
		onchange?: (value: string) => void;
	}

	let { markdown, onchange }: Props = $props();

	let container: HTMLDivElement;
	let repairInput = $state<HTMLInputElement | undefined>(undefined);
	let repairPath = $state<string | null>(null);
	let repairError = $state('');
	let html = $state('');

	const TRANSPARENT_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
	const TASK_LINE_RE = /^(\s*)([-*]) \[([ xX])\]/;

	let purifyPromise: Promise<typeof import('dompurify').default> | undefined;

	function getPurify() {
		purifyPromise ??= import('dompurify').then((module) => module.default);
		return purifyPromise;
	}

	function resizeImage(image: HTMLImageElement, path: string): HTMLElement {
		const wrapper = document.createElement('span');
		wrapper.className = 'attachment-image group relative inline-block max-w-full';
		image.replaceWith(wrapper);
		wrapper.appendChild(image);

		attachImageResizeHandles(image, wrapper, ({ width, height }) => {
			const next = replaceAttachmentImageSize(markdown, path, width, height, image.alt);
			if (next !== markdown) onchange?.(next);
		});

		return wrapper;
	}

	function startRepair(path: string) {
		repairPath = path;
		repairError = '';
		if (repairInput) {
			repairInput.value = '';
			repairInput.click();
		}
	}

	async function handleRepairFile(event: Event) {
		const input = event.target as HTMLInputElement;
		const file = input.files?.[0];
		const path = repairPath;
		input.value = '';
		repairPath = null;
		if (!file || !path) return;

		try {
			const attachment = await saveAttachment(file, file.name || 'attachment');
			const next = replaceAttachmentPath(markdown, path, attachmentPath(attachment));
			repairError = '';
			if (next !== markdown) onchange?.(next);
		} catch (cause) {
			repairError = cause instanceof Error ? cause.message : String(cause);
		}
	}

	function decorateFileLink(link: HTMLAnchorElement, path: string) {
		void getAttachmentByPath(path).then((attachment) => {
			if (!attachment) {
				link.replaceWith(
					createBrokenAttachmentCard({
						path,
						kind: 'file',
						onReplace: onchange ? startRepair : undefined
					})
				);
				return;
			}

			link.replaceWith(createAttachmentFileCard(path, attachment));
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
			const wrapper = resizeImage(image, path);
			void getAttachmentByPath(path).then(async (attachment) => {
				if (!attachment) {
					wrapper.replaceWith(
						createBrokenAttachmentCard({
							path,
							kind: 'image',
							onReplace: onchange ? startRepair : undefined
						})
					);
					return;
				}

				if (!isInlineImageMime(attachment.mime)) {
					wrapper.replaceWith(createAttachmentFileCard(path, attachment));
					return;
				}

				const url = await resolveAttachmentUrl(path);
				if (url) {
					image.src = url;
				} else {
					wrapper.replaceWith(
						createBrokenAttachmentCard({
							path,
							kind: 'image',
							onReplace: onchange ? startRepair : undefined
						})
					);
				}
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
				ADD_ATTR: ['checked', 'disabled', 'type', 'data-attachment-src', 'width', 'height']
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

<input
	bind:this={repairInput}
	type="file"
	class="sr-only"
	aria-hidden="true"
	tabindex="-1"
	onchange={handleRepairFile}
/>

{#if repairError}
	<p
		class="mx-auto mt-2 max-w-[52rem] px-4 text-xs text-red-600 dark:text-red-300"
		aria-live="polite"
	>
		Could not replace the attachment: {repairError}
	</p>
{/if}
