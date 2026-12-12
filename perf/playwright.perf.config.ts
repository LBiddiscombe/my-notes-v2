import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseURL = process.env.PERF_BASE_URL ?? 'http://127.0.0.1:4174';

export default defineConfig({
	testDir: path.join(root, 'perf/tests'),
	outputDir: path.join(root, 'perf/results/artifacts'),
	fullyParallel: false,
	workers: 1,
	retries: 0,
	timeout: 15 * 60_000,
	reporter: [['list']],
	use: {
		baseURL,
		trace: 'off',
		video: 'off',
		acceptDownloads: true,
		...devices['Desktop Chrome'],
		viewport: { width: 1440, height: 900 }
	},
	projects: [{ name: 'chromium' }],
	webServer: process.env.PERF_BASE_URL
		? undefined
		: {
				command:
					'NO_PROXY="*" npm run dev -- --port 4174 --host 127.0.0.1 --strictPort --bypass-lock',
				cwd: root,
				url: baseURL,
				reuseExistingServer: true,
				timeout: 120_000
			}
});
