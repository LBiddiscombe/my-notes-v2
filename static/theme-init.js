(() => {
	try {
		const stored = localStorage.getItem('my-notes-theme');
		const preference = ['system', 'light', 'dark'].includes(stored) ? stored : 'system';
		const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
		const resolved = preference === 'system' ? (prefersDark ? 'dark' : 'light') : preference;
		document.documentElement.dataset.theme = resolved;
		document.documentElement.dataset.themePreference = preference;
		document
			.querySelector('meta[name="theme-color"]')
			?.setAttribute('content', resolved === 'dark' ? '#0c0a09' : '#fafaf9');
	} catch {
		document.documentElement.dataset.theme = 'light';
	}
})();
