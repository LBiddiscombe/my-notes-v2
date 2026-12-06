<script lang="ts">
	import { X } from '@lucide/svelte';
	import { clearNotice, noticeState } from '#lib/stores/notice.svelte';

	let busy = $state(false);

	async function runAction() {
		const action = noticeState.action;
		clearNotice();
		if (!action) return;

		busy = true;
		try {
			await action();
		} finally {
			busy = false;
		}
	}
</script>

{#if noticeState.message}
	<div
		class="fixed bottom-4 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 items-center gap-3 rounded-xl border border-stone-700 bg-stone-900 px-4 py-3 text-stone-100 shadow-2xl dark:border-stone-700 print:hidden"
		role="status"
	>
		<p class="min-w-0 flex-1 text-sm">{noticeState.message}</p>

		{#if noticeState.actionLabel && noticeState.action}
			<button
				type="button"
				disabled={busy}
				class="shrink-0 rounded-lg bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-900 transition hover:bg-white disabled:opacity-60"
				onclick={() => void runAction()}
			>
				{noticeState.actionLabel}
			</button>
		{/if}

		<button
			type="button"
			class="shrink-0 rounded-md p-1 text-stone-400 transition hover:bg-stone-800 hover:text-stone-100"
			onclick={clearNotice}
			aria-label="Dismiss"
		>
			<X size={15} strokeWidth={2} />
		</button>
	</div>
{/if}
