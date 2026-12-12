import fs from 'node:fs';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { buildDataset } from './dataset/model.mjs';
import { profiles } from './dataset/profiles.mjs';

const args = parseArgs(process.argv.slice(2));
const profileName = args.profile ?? 'work';
const selectedProfile = profiles[profileName];

if (!selectedProfile) {
	console.error(
		`Unknown profile "${profileName}". Choose one of: ${Object.keys(profiles).join(', ')}`
	);
	process.exit(1);
}

const profile = { ...selectedProfile, ...(args.today ? { today: args.today } : {}) };
const seed = Number(args.seed ?? profile.seed ?? 1);
const dataset = buildDataset(profile, seed);
const outputDirectory = path.resolve(args.out ?? `datasets/${profileName}-${seed}`);

const manifest = {
	version: 1,
	exportedAt: new Date().toISOString(),
	notes: dataset.notes,
	attachments: dataset.attachments.map(({ bytes: _bytes, ...record }) => record),
	importBatches: dataset.importBatches
};

const files = {
	'database.json': strToU8(JSON.stringify(manifest, null, 2))
};

for (const attachment of dataset.attachments) {
	files[`attachments/${attachment.id}/${attachment.filename}`] = new Uint8Array(attachment.bytes);
}

const zipped = zipSync(files, { level: 6 });
fs.mkdirSync(outputDirectory, { recursive: true });

const backupPath = path.join(outputDirectory, 'v2-backup.zip');
fs.writeFileSync(backupPath, Buffer.from(zipped));

const report = {
	...dataset.summary,
	zipBytes: zipped.length,
	backup: path.relative(process.cwd(), backupPath),
	generatedAt: new Date().toISOString(),
	profileTarget: profile
};
fs.writeFileSync(path.join(outputDirectory, 'summary.json'), JSON.stringify(report, null, 2));

printSummary(report);

function printSummary(summary) {
	const lines = [
		`Generated ${profileName} dataset (seed ${seed})`,
		`  Notes:       ${formatNumber(summary.notes.total)} (${formatNumber(
			summary.notes.pages
		)} pages, ${formatNumber(summary.notes.journals)} journals)`,
		`  Markdown:    ${formatNumber(summary.notes.markdownChars.sum)} chars`,
		`  Tasks:       ${formatNumber(summary.tasks.total)} (${formatNumber(
			summary.tasks.completed
		)} completed, ${formatNumber(summary.tasks.open)} open, ${formatNumber(
			summary.tasks.openCarriedOver
		)} carried over)`,
		`  Tags:        ${formatNumber(summary.tags.unique)} unique, ${formatNumber(
			summary.tags.assignments
		)} assignments`,
		`  Links:       ${formatNumber(summary.links.internal)} internal, ${formatNumber(
			summary.links.external
		)} external`,
		`  Attachments: ${formatNumber(summary.attachments.count)} files, ${formatBytes(
			summary.attachments.totalBytes
		)}`,
		`  ZIP:         ${summary.backup} (${formatBytes(summary.zipBytes)})`,
		'',
		'Restore it from Settings → Backup & restore. The output directory is gitignored.'
	];

	console.log(lines.join('\n'));
}

function formatNumber(value) {
	return Math.round(value).toLocaleString('en-GB');
}

function formatBytes(bytes) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10} KB`;
	return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

function parseArgs(argv) {
	const result = {};

	for (let index = 0; index < argv.length; index += 1) {
		const argument = argv[index];
		if (!argument.startsWith('--')) continue;
		const [key, inlineValue] = argument.slice(2).split('=');
		result[key] = inlineValue ?? argv[index + 1];
		if (inlineValue === undefined) index += 1;
	}

	return result;
}
