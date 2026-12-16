<script lang="ts">
	import { resolveAttachmentUrl } from '#lib/db/attachments';

	interface Props {
		path: string;
		alt: string;
		version: string;
		class?: string;
		loading?: 'lazy' | 'eager';
	}

	let { path, alt, version, class: className = '', loading = 'lazy' }: Props = $props();

	let url = $state<string | undefined>(undefined);
	let failed = $state(false);

	$effect(() => {
		const target = path;
		void version;
		let cancelled = false;

		failed = false;
		url = undefined;

		void resolveAttachmentUrl(target)
			.then((resolved) => {
				if (cancelled) return;
				if (resolved) url = resolved;
				else failed = true;
			})
			.catch(() => {
				if (!cancelled) failed = true;
			});

		return () => {
			cancelled = true;
		};
	});
</script>

{#if url}
	<img src={url} {alt} {loading} decoding="async" class={className} />
{:else if failed}
	<span class="text-xs text-stone-400 dark:text-stone-500">Preview unavailable</span>
{:else}
	<span
		class="h-5 w-5 animate-spin rounded-full border-2 border-stone-300 border-t-stone-600 dark:border-stone-600 dark:border-t-stone-300"
		aria-hidden="true"
	></span>
{/if}
