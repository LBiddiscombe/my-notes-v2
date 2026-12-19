<script lang="ts">
	import { tick } from 'svelte';
	import { renderAttachment, TRANSPARENT_IMAGE } from '#lib/attachments/render';
	import { attachmentPath, saveAttachment } from '#lib/db/attachments';
	import { mermaidHelper } from '#lib/editor/extensions/wysiwygMarkdown/widgets/mermaidHelper';
	import { readNote, replaceAttachmentPath, toggleTask } from '#lib/noteSyntax';
	import { parseAttachmentReference } from '#lib/attachments/reference';
	import type { ImageAlignment } from '#lib/utils/imagePresentation';
	import { parseImagePresentation } from '#lib/utils/imagePresentation';
	import { DEFAULT_MERMAID_PRESENTATION, parseMermaidInfo } from '#lib/utils/mermaidPresentation';
	import { renderMarkdownHtml } from '#lib/utils/markdownHtml';
	import { followInternalLink } from '#lib/utils/linkNavigation';
	import { applyExternalLinkTarget } from '#lib/utils/linkTargets';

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
			const next = replaceAttachmentPath(markdown, path, attachmentPath(attachment)).markdown;
			repairError = '';
			if (next !== markdown) onchange?.(next);
		} catch (cause) {
			repairError = cause instanceof Error ? cause.message : String(cause);
		}
	}

	function wrapTaskContent(root: HTMLElement) {
		for (const item of root.querySelectorAll<HTMLLIElement>('li')) {
			const checkbox = item.querySelector<HTMLInputElement>(':scope > input[type="checkbox"]');
			if (!checkbox) continue;

			// Keep the text (and inline chips) in one grid column beside the
			// checkbox, leaving nested lists as their own grid rows.
			const content = document.createElement('span');
			content.className = 'md-task-content';
			let node = checkbox.nextSibling;
			while (node) {
				const next = node.nextSibling;
				if (node instanceof Element && (node.tagName === 'UL' || node.tagName === 'OL')) {
					node = next;
					continue;
				}
				content.append(node);
				node = next;
			}
			checkbox.after(content);
		}
	}

	function decorate(source: string) {
		if (!container) return;
		wrapTaskContent(container);

		for (const codeBlock of container.querySelectorAll<HTMLElement>(
			'pre > code.language-mermaid'
		)) {
			const pre = codeBlock.parentElement;
			if (!pre) continue;
			const parsed = parseMermaidInfo(pre.dataset.mermaidInfo ?? 'mermaid');
			const diagram = mermaidHelper.text2SVG(
				codeBlock.textContent ?? '',
				parsed?.presentation ?? DEFAULT_MERMAID_PRESENTATION
			);
			diagram.classList.add('mermaid-preview');
			pre.replaceWith(diagram);
		}

		const inputs = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
		const tasks = readNote(source).tasks;

		for (let taskIndex = 0; taskIndex < tasks.length; taskIndex += 1) {
			const input = inputs[taskIndex];
			if (!input) continue;
			input.dataset.taskIndex = String(taskIndex);
			input.disabled = false;
			input.classList.add('cursor-pointer');
		}

		for (const image of container.querySelectorAll<HTMLImageElement>('img[data-attachment-src]')) {
			const rawSrc = image.dataset.attachmentSrc;
			if (!rawSrc) continue;

			const path = parseAttachmentReference(rawSrc)?.path ?? rawSrc;
			const presentation = parseImagePresentation(rawSrc);
			const width = Number(image.getAttribute('width')) || undefined;
			const height = Number(image.getAttribute('height')) || undefined;
			const align = (image.dataset.align as ImageAlignment | undefined) ?? presentation.align;
			const rendered = renderAttachment(path, {
				kind: 'image',
				alt: image.alt,
				width,
				height,
				align,
				presentation,
				onReplace: onchange ? startRepair : undefined
			});

			image.replaceWith(rendered);
		}

		for (const link of container.querySelectorAll<HTMLAnchorElement>('a[href^="attachments/"]')) {
			const path = link.getAttribute('href');
			if (!path) continue;

			link.replaceWith(
				renderAttachment(path, {
					kind: 'file',
					onReplace: onchange ? startRepair : undefined
				})
			);
		}

		for (const link of container.querySelectorAll<HTMLAnchorElement>('a[href]')) {
			applyExternalLinkTarget(link);
		}
	}

	$effect(() => {
		const source = markdown;
		let cancelled = false;

		if (container) container.dataset.previewReady = 'false';

		void renderMarkdownHtml(source, {
			preserveBlankLines: true,
			transform: (rendered) =>
				rendered.replace(
					/<img([^>]*?)src="(attachments\/[^"]+)"([^>]*?)>/g,
					(_match, before: string, path: string, after: string) =>
						`<img${before}src="${TRANSPARENT_IMAGE}" data-attachment-src="${path}"${after}>`
				)
		}).then((rendered) => {
			if (cancelled) return;

			html = rendered;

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
		const link = target?.closest<HTMLAnchorElement>('a[href]');
		if (link && followInternalLink(event, link.getAttribute('href') ?? '')) return;

		const input = target?.closest<HTMLInputElement>('input[type="checkbox"]');
		if (!input?.dataset.taskIndex) return;

		event.preventDefault();
		event.stopPropagation();
		onchange?.(toggleTask(markdown, Number(input.dataset.taskIndex)).markdown);
	}
</script>

<div
	bind:this={container}
	class="markdown-body mx-auto max-w-[var(--content-max-width)] pb-8"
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
		class="mx-auto mt-2 max-w-[var(--content-max-width)] px-4 text-xs text-red-600 dark:text-red-300"
		aria-live="polite"
	>
		Could not replace the attachment: {repairError}
	</p>
{/if}
