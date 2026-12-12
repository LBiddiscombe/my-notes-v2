<script lang="ts">
	import type { Component } from 'svelte';
	import { resolve } from '$app/paths';

	interface Props {
		title: string;
		description: string;
		icon: Component<{ size?: number; strokeWidth?: number; class?: string }>;
	}

	let { title, description, icon: Icon }: Props = $props();
</script>

<div class="grid h-full place-items-center px-6 py-10">
	<div class="max-w-md text-center">
		<div
			class="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-stone-900 dark:text-stone-400"
		>
			<Icon size={23} strokeWidth={1.7} />
		</div>
		<h1 class="mt-5 font-heading text-3xl font-semibold tracking-tight">{title}</h1>
		<p class="mt-3 text-sm leading-relaxed text-stone-500 dark:text-stone-400">{description}</p>
		<a
			href={resolve('/notes')}
			class="mt-6 inline-flex rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-900"
		>
			Back to notes
		</a>
	</div>
</div>
