import { createHash } from 'node:crypto';
import { addDays, dayNumber, isoFromDate, isWeekend, isoFromDay, timestamp } from './dates.mjs';
import { makePngOfSize } from './png.mjs';
import { quantileValues, summariseNumbers } from './quantiles.mjs';
import { createRandom, uuid } from './random.mjs';

const HUB_TITLES = [
	'Weeknight Dinners',
	'Sourdough Notes',
	'Pantry Basics',
	'Meal Prep Plans',
	'Slow Cooker Favourites',
	'Vegetable Sides',
	'Sauce Index',
	'Breakfast Ideas',
	'Freezer Notes',
	'Party Menus'
];

const ADJECTIVES = [
	'Roast',
	'Slow-Cooked',
	'Charred',
	'Braised',
	'Crispy',
	'Smoky',
	'Garlicky',
	'Lemony',
	'Herby',
	'Spiced',
	'Salted',
	'Brown-Butter',
	'Grilled',
	'Poached',
	'Pickled',
	'Fermented'
];

const MAINS = [
	'Chicken',
	'Lamb',
	'Beef',
	'Pork',
	'Salmon',
	'Cod',
	'Chickpeas',
	'Lentils',
	'Mushrooms',
	'Tomatoes',
	'Squash',
	'Cabbage',
	'Potatoes',
	'Pasta',
	'Rice',
	'Noodles',
	'Tofu',
	'Eggs',
	'Beans',
	'Cauliflower'
];

const SUFFIXES = [
	'with Lemon',
	'with Herb Oil',
	'and Greens',
	'in Broth',
	'on Toast',
	'with Yoghurt',
	'and Pickles',
	'with Chilli',
	'under a Crust',
	'with Anchovy',
	'and Butter Beans',
	'for the Freezer'
];

const TECHNIQUES = [
	'Sourdough Starter',
	'Pasta Dough',
	'Chicken Stock',
	'Mayonnaise',
	'Pickled Onions',
	'Roasted Garlic',
	'Cured Salmon',
	'Tomato Sauce',
	'Flatbreads',
	'Shortcrust Pastry'
];

const TAG_LINES = [
	'Made this for a quick dinner and kept the leftovers for lunch.',
	'The sauce improves after a night in the fridge.',
	'Next time use a little more acid at the end.',
	'The oven runs hot here, so check it early.',
	'Good with rice, flatbreads or a sharp green salad.',
	'This one freezes well; portion it before cooling completely.',
	'The prep is mostly hands-off once everything is in the pan.',
	'A useful base recipe that takes well to whatever is in the fridge.'
];

const JOURNAL_SENTENCES = [
	'Cooked a simple dinner and wrote down what worked.',
	'Prep for tomorrow was quicker than expected.',
	'Used up the last of the vegetables in a soup.',
	'The bread came out with a good crust and an open crumb.',
	'Made a double batch and froze half for a busy week.',
	'Kept the seasoning light and added chilli at the table.',
	'The market had good tomatoes, so sauce went on the list.',
	'Leftovers were better the next day, as usual.',
	'Tested a shorter prove and preferred the tighter crumb.',
	'Office lunch was rice, pickles and the rest of the roast.'
];

const PAGE_SENTENCES = [
	'Serve this with something sharp to cut through the richness.',
	'Let the pan heat properly before adding the aromatics.',
	'Season in layers rather than all at once at the end.',
	'A wide pan gives more colour than a deep pot.',
	'Rest the meat for at least ten minutes before slicing.',
	'The sauce can be made ahead and reheated gently.',
	'Keep the herbs whole until the last minute so they stay bright.',
	'Add the liquid a little at a time to keep the texture loose.',
	'This is a good recipe for using up odds and ends from the fridge.',
	'Write down the timings for your own oven; they vary a lot.'
];

const TASK_TEXTS = [
	'Buy basil',
	'Defrost chicken',
	'Prep sourdough',
	'Cook rice',
	'Chill dough',
	'Label leftovers',
	'Pick up lemons',
	'Roast garlic',
	'Make stock',
	'Soak beans',
	'Chop onions',
	'Wash greens',
	'Grate cheese',
	'Toast spices',
	'Portion sauce',
	'Buy yoghurt',
	'Clean the fridge',
	'Plan next week',
	'Take bread out',
	'Marinate tofu',
	'Sharpen knives',
	'Freeze the rest'
];

const EXTERNAL_DOMAINS = [
	'cooking.example.com',
	'recipes.example.org',
	'kitchen.example.net',
	'notes.example.com'
];

const EXTERNAL_PATHS = ['recipes', 'techniques', 'guides', 'notes'];

const EXTERNAL_LABELS = ['Source', 'Reference', 'Technique', 'Background', 'Further reading'];

/**
 * The factory. It turns a profile (a spec sheet of counts and distributions)
 * into a deterministic synthetic Library plus its attachment bytes.
 *
 * It never reads real notes. It invents recipe/food-journal content, then shapes
 * the counts, lengths, links and attachments to match the profile.
 */
export function buildDataset(profile, seed = profile.seed ?? 1) {
	const random = createRandom(seed);
	const today = profile.today;

	const latestJournalDate = addDays(today, profile.notes.latestJournalOffsetDays ?? 0);
	const earliestJournalDate = addDays(latestJournalDate, -(profile.notes.journalSpanDays - 1));
	const latestUpdatedDate = addDays(today, -1);

	const journalDates = pickJournalDates(
		profile.notes.journals,
		earliestJournalDate,
		latestJournalDate,
		random
	);
	const titles = makePageTitles(profile.notes.pages, random);
	const slugs = makeSlugs(titles);

	const pageNotes = titles.map((title, index) => ({
		id: index + 1,
		kind: 'page',
		slug: slugs[index],
		title,
		markdown: '',
		bookmarked: false,
		createdAt: timestamp(earliestJournalDate, 9),
		updatedAt: timestamp(earliestJournalDate, 9),
		tags: [],
		tasks: [],
		internalLinks: [],
		externalLinks: [],
		attachmentIds: [],
		features: {}
	}));

	const journalNotes = journalDates.map((date, index) => {
		const effectiveDate = date > latestUpdatedDate ? latestUpdatedDate : date;
		return {
			id: pageNotes.length + index + 1,
			kind: 'journal',
			journalDate: date,
			title: `Journal ${date}`,
			markdown: '',
			bookmarked: false,
			createdAt: timestamp(effectiveDate, 8, random.int(0, 59)),
			updatedAt: timestamp(effectiveDate, 17, random.int(0, 59)),
			tags: [],
			tasks: [],
			internalLinks: [],
			externalLinks: [],
			attachmentIds: [],
			features: {}
		};
	});

	const allNotes = [...pageNotes, ...journalNotes];

	assignPageDates(pageNotes, earliestJournalDate, latestUpdatedDate, random);
	assignBookmarks(pageNotes, profile.notes.bookmarked, random);
	assignTags(pageNotes, profile.tags, random);
	assignTargets(pageNotes, journalNotes, profile.notes, random);

	assignFeatures(pageNotes, profile.content);
	assignLinks(pageNotes, journalNotes, allNotes, profile.links, random);
	assignTasks(pageNotes, journalNotes, profile.tasks, today, random);
	const attachments = assignAttachments(pageNotes, journalNotes, profile, random);

	for (const note of allNotes) note.markdown = buildMarkdown(note, attachments, random);

	validateDataset(allNotes, attachments);

	const batchId = `batch-${uuid(random)}`;
	const importBatch = {
		id: batchId,
		createdAt: timestamp(earliestJournalDate, 9),
		status: 'completed',
		sourceFiles: ['recipes_db.json', 'kitchen_db.json'],
		counts: { imported: allNotes.length, skipped: 0, attachments: attachments.length }
	};

	for (const note of allNotes) {
		note.legacyId = `recipes_db:${note.id}`;
		note.importBatchId = batchId;
	}

	const manifestNotes = allNotes
		.map((note) => ({
			id: note.id,
			kind: note.kind,
			...(note.kind === 'page' ? { slug: note.slug } : { journalDate: note.journalDate }),
			markdown: note.markdown,
			bookmarked: note.bookmarked,
			createdAt: note.createdAt,
			updatedAt: note.updatedAt,
			legacyId: note.legacyId,
			importBatchId: note.importBatchId
		}))
		.sort((a, b) => (a.id ?? 0) - (b.id ?? 0));

	return {
		profile: profile.name,
		seed,
		notes: manifestNotes,
		attachments,
		importBatches: [importBatch],
		summary: buildSummary({
			profile,
			seed,
			notes: allNotes,
			attachments,
			importBatches: [importBatch],
			today
		})
	};
}

function makePageTitles(count, random) {
	const titles = [];
	const used = new Set();

	for (const title of [...HUB_TITLES, ...TECHNIQUES]) {
		if (titles.length >= count) break;
		if (used.has(title.toLowerCase())) continue;
		used.add(title.toLowerCase());
		titles.push(title);
	}

	while (titles.length < count) {
		const title = `${random.pick(ADJECTIVES)} ${random.pick(MAINS)} ${random.pick(SUFFIXES)}`;
		const key = title.toLowerCase();
		if (used.has(key)) continue;
		used.add(key);
		titles.push(title);
	}

	return titles;
}

function makeSlugs(titles) {
	const used = new Set();

	return titles.map((title) => {
		const base = slugify(title);
		let slug = base;
		let suffix = 2;
		while (used.has(slug)) slug = `${base}-${suffix++}`;
		used.add(slug);
		return slug;
	});
}

function slugify(value) {
	const slug = value
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[^\w\s-]/g, '')
		.trim()
		.replace(/[\s_]+/g, '-')
		.replace(/-+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, 80);

	return slug || 'note';
}

function pickJournalDates(count, earliest, latest, random) {
	const total = dayNumber(latest) - dayNumber(earliest) + 1;
	if (count >= total) {
		const all = [];
		for (let day = dayNumber(earliest); day <= dayNumber(latest); day += 1) {
			all.push(isoFromDay(day));
		}
		return all;
	}

	const selected = new Set([earliest, latest]);
	const candidates = [];

	for (let day = dayNumber(earliest); day <= dayNumber(latest); day += 1) {
		const iso = isoFromDay(day);
		if (selected.has(iso)) continue;
		const weight = isWeekend(iso) ? 0.55 : 1;
		candidates.push({ iso, key: -Math.log(random.next()) / weight });
	}

	candidates.sort((a, b) => a.key - b.key);
	for (const candidate of candidates) {
		if (selected.size >= count) break;
		selected.add(candidate.iso);
	}

	return [...selected].sort();
}

function assignPageDates(pageNotes, earliest, latest, random) {
	for (const [index, note] of pageNotes.entries()) {
		let createdDay;

		if (index === 0) {
			createdDay = earliest;
		} else if (index === pageNotes.length - 1) {
			createdDay = latest;
		} else {
			const earliestDay = dayNumber(earliest);
			const latestDay = dayNumber(latest);
			createdDay = isoFromDay(random.int(earliestDay, latestDay - 30));
		}

		const createdHour = random.int(8, 20);
		const latestUpdatedDay = dayNumber(latest);
		const createdDayNumber = dayNumber(createdDay);
		const maxUpdated = Math.min(latestUpdatedDay, createdDayNumber + 400);
		const updatedDay =
			index < HUB_TITLES.length
				? isoFromDay(
						random.int(Math.max(createdDayNumber, latestUpdatedDay - 60), latestUpdatedDay)
					)
				: isoFromDay(random.int(createdDayNumber, Math.max(createdDayNumber, maxUpdated)));

		note.createdAt = timestamp(createdDay, createdHour, random.int(0, 59));
		note.updatedAt = timestamp(updatedDay, random.int(8, 21), random.int(0, 59));
	}
}

function assignBookmarks(pageNotes, count, random) {
	for (const note of random.sample(pageNotes, count)) note.bookmarked = true;
}

function assignTags(pageNotes, tagsProfile, random) {
	const pool = random.sample(pageNotes, Math.min(tagsProfile.notesWithTags, pageNotes.length));
	for (const note of pool) note.tags = [];

	for (const [name, count] of tagsProfile.definitions) {
		const candidates = random
			.shuffle(pool.filter((note) => !note.tags.includes(name)))
			.sort((a, b) => a.tags.length - b.tags.length);

		for (let index = 0; index < count && candidates.length > 0; index += 1) {
			candidates[index % candidates.length].tags.push(name);
		}
	}
}

function assignTargets(pageNotes, journalNotes, notesProfile, random) {
	const pageTargets = quantileValues(notesProfile.pages, {
		...notesProfile.pageChars,
		sum: notesProfile.pageChars.sum
	});
	const journalTargets = quantileValues(notesProfile.journals, {
		...notesProfile.journalChars,
		sum: notesProfile.journalChars.sum
	});

	const shuffledPageTargets = random.shuffle(pageTargets);
	const shuffledJournalTargets = random.shuffle(journalTargets);

	pageNotes.forEach((note, index) => {
		const tagLine = note.tags.map((tag) => `#${tag}`).join(' ');
		const prefix = tagLine ? `# ${note.title}\n\n${tagLine}` : `# ${note.title}`;
		const minTarget = prefix.length + 1;
		note.target = Math.max(minTarget, shuffledPageTargets[index]);
		note.minTarget = minTarget;
	});

	journalNotes.forEach((note, index) => {
		note.target = Math.max(1, shuffledJournalTargets[index]);
		note.minTarget = 1;
	});

	trimTargets(pageNotes, notesProfile.pageChars.sum);
	trimTargets(journalNotes, notesProfile.journalChars.sum);
}

function trimTargets(notes, targetSum) {
	let excess = notes.reduce((total, note) => total + note.target, 0) - targetSum;
	if (excess <= 0) return;

	const ordered = [...notes].sort((a, b) => b.target - a.target);

	while (excess > 0) {
		let changed = false;
		for (const note of ordered) {
			if (note.target > note.minTarget && excess > 0) {
				note.target -= 1;
				excess -= 1;
				changed = true;
			}
		}
		if (!changed) break;
	}
}

function assignFeatures(pageNotes, contentProfile) {
	const pool = [...pageNotes].sort((a, b) => b.target - a.target);
	const mermaid = pool.slice(0, Math.min(contentProfile.notesWithMermaid, pool.length));
	const codeStart = mermaid.length;
	const codeCount = Math.max(
		0,
		contentProfile.notesWithFencedCode - contentProfile.notesWithMermaid
	);
	const code = pool.slice(codeStart, codeStart + codeCount);
	const tables = pool.slice(0, Math.min(contentProfile.notesWithTables, pool.length));

	for (const note of mermaid) note.features.mermaid = true;
	for (const note of code) note.features.code = true;
	for (const note of tables) note.features.table = true;
}

function assignTasks(pageNotes, journalNotes, tasksProfile, today, random) {
	const pageTaskCount = tasksProfile.total - tasksProfile.inJournals;
	const pageOpen = tasksProfile.open - tasksProfile.openCarriedOver;
	const pageCompleted = pageTaskCount - pageOpen;
	const journalOpen = tasksProfile.openCarriedOver;
	const journalCompleted = tasksProfile.inJournals - journalOpen;
	const completedWithoutDate = pageCompleted + journalCompleted - tasksProfile.withCompletedDate;

	const pagePool = [...pageNotes]
		.filter((note) => note.target > 500)
		.sort((a, b) => b.target - a.target);
	const pageTaskNotes = random
		.sample(pagePool, Math.min(tasksProfile.pageTaskNotes, pagePool.length))
		.sort((a, b) => b.target - a.target);
	const pageCounts = distributeCounts(
		pageTaskCount,
		pageTaskNotes.length,
		random,
		Math.max(2, Math.ceil(pageTaskCount / Math.max(1, pageTaskNotes.length)) + 3)
	).sort((a, b) => b - a);

	const journalPool = journalNotes
		.filter((note) => note.target > 300)
		.sort((a, b) => b.target - a.target);
	const journalTaskNotes = random
		.sample(journalPool, Math.min(tasksProfile.journalTaskNotes, journalPool.length))
		.sort((a, b) => b.target - a.target);
	const journalCounts = quantileValues(journalTaskNotes.length, {
		...tasksProfile.perNote,
		sum: journalCompleted + journalOpen
	}).sort((a, b) => b - a);

	const dueDate = addDays(today, 10);
	let missingDates = Math.max(0, completedWithoutDate);

	pageTaskNotes.forEach((note, noteIndex) => {
		const count = pageCounts[noteIndex] ?? 1;
		note.tasks = [];

		for (let index = 0; index < count; index += 1) {
			note.tasks.push({
				text: random.pick(TASK_TEXTS),
				checked: true,
				completedDate: randomCompletedDate(note.createdAt, today, random),
				dueDate: undefined,
				plannedDay: undefined
			});
		}
	});

	for (let index = 0; index < pageOpen && index < pageTaskNotes.length; index += 1) {
		const task = pageTaskNotes[index].tasks[0];
		if (!task) continue;
		task.checked = false;
		task.completedDate = undefined;
		if (index === 0) task.dueDate = dueDate;
	}

	for (const note of pageTaskNotes) {
		for (const task of note.tasks) {
			if (!task.checked) continue;
			if (missingDates > 0) {
				task.completedDate = undefined;
				missingDates -= 1;
			}
		}
	}

	journalTaskNotes.forEach((note, noteIndex) => {
		const count = journalCounts[noteIndex] ?? 1;
		note.tasks = [];

		for (let index = 0; index < count; index += 1) {
			note.tasks.push({
				text: random.pick(TASK_TEXTS),
				checked: true,
				completedDate: note.journalDate,
				dueDate: undefined,
				plannedDay: note.journalDate
			});
		}
	});

	const eligibleOpenNotes = random.shuffle(
		journalTaskNotes.filter((note) => note.journalDate < today && note.tasks.length > 0)
	);
	let remainingOpen = journalOpen;

	for (const note of eligibleOpenNotes) {
		if (remainingOpen <= 0) break;
		const task = note.tasks.find((candidate) => candidate.checked);
		if (!task) continue;
		task.checked = false;
		task.completedDate = undefined;
		remainingOpen -= 1;
	}

	// If the profile asks for more carried-over tasks than there are past Journal
	// notes with Tasks, spread the rest across the same Notes.
	for (const note of eligibleOpenNotes) {
		if (remainingOpen <= 0) break;
		for (const task of note.tasks) {
			if (remainingOpen <= 0) break;
			if (!task.checked) continue;
			task.checked = false;
			task.completedDate = undefined;
			remainingOpen -= 1;
		}
	}
}

function distributeCounts(total, count, random, max) {
	if (count <= 0) return [];
	const values = new Array(count).fill(1);
	let remaining = total - count;

	while (remaining > 0) {
		const index = random.int(0, count - 1);
		if (values[index] < max) {
			values[index] += 1;
			remaining -= 1;
		}
	}

	return values;
}

function randomCompletedDate(createdAt, today, random) {
	const start = dayNumber(isoFromDate(createdAt));
	const end = dayNumber(today);
	const day = random.int(Math.min(start, end), Math.max(start, end));
	return isoFromDay(day);
}

function assignLinks(pageNotes, journalNotes, allNotes, linksProfile, random) {
	const pageSourcePool = pageNotes.filter((note) => note.target > 200);
	const pageSourceBase =
		pageSourcePool.length >= linksProfile.pageSources ? pageSourcePool : pageNotes;
	const pageSources = random.sample(
		pageSourceBase,
		Math.min(linksProfile.pageSources, pageSourceBase.length)
	);

	const journalSourcePool = journalNotes.filter((note) => note.target > 200);
	const journalSourceBase =
		journalSourcePool.length >= linksProfile.journalSources ? journalSourcePool : journalNotes;
	const journalSources = random.sample(
		journalSourceBase,
		Math.min(linksProfile.journalSources, journalSourceBase.length)
	);
	const sources = [...pageSources, ...journalSources];

	const hubTargets = pageNotes.slice(0, linksProfile.targetFanout.length);
	const otherTargets = random.sample(
		pageNotes.filter((note) => !hubTargets.includes(note)),
		Math.max(0, linksProfile.targetFanout.length - hubTargets.length)
	);
	const targets = [...hubTargets, ...otherTargets];

	const targetStates = targets.map((target, index) => ({
		target,
		remaining: linksProfile.targetFanout[index] ?? 0,
		sources: new Set()
	}));

	for (const source of random.shuffle(sources)) {
		const eligible = targetStates
			.filter(
				(state) => state.remaining > 0 && state.target !== source && !state.sources.has(source)
			)
			.sort((a, b) => b.remaining - a.remaining);

		if (eligible.length === 0) continue;
		eligible[0].sources.add(source);
		eligible[0].remaining -= 1;
	}

	while (targetStates.some((state) => state.remaining > 0)) {
		const state = random.pick(targetStates.filter((candidate) => candidate.remaining > 0));
		const available = sources.filter(
			(source) => source !== state.target && !state.sources.has(source)
		);

		if (available.length === 0) {
			state.remaining = 0;
			continue;
		}

		const source = random.pick(available);
		state.sources.add(source);
		state.remaining -= 1;
	}

	const pairs = [];
	for (const state of targetStates) {
		for (const source of state.sources) {
			source.internalLinks.push({ target: state.target });
			pairs.push({ source, target: state.target });
		}
	}

	const selfTarget =
		random.pick(pageSources.filter((note) => !targets.includes(note))) ?? random.pick(pageSources);
	if (selfTarget) selfTarget.internalLinks.push({ target: selfTarget });

	for (let index = 0; index < linksProfile.duplicateLinks && pairs.length > 0; index += 1) {
		const pair = random.pick(pairs);
		pair.source.internalLinks.push({ target: pair.target });
	}

	const externalPool = allNotes.filter((note) => note.target > 80);
	const externalBase = externalPool.length >= linksProfile.externalNotes ? externalPool : allNotes;
	const externalNotes = random
		.sample(externalBase, Math.min(linksProfile.externalNotes, externalBase.length))
		.sort((a, b) => b.target - a.target);
	const externalCounts = quantileValues(externalNotes.length, {
		...linksProfile.externalPerNote,
		sum: linksProfile.external
	}).sort((a, b) => b - a);

	externalNotes.forEach((note, noteIndex) => {
		const count = externalCounts[noteIndex] ?? 1;
		const pathBase = note.kind === 'page' ? note.slug : note.journalDate;

		for (let index = 0; index < count; index += 1) {
			const domain = random.pick(EXTERNAL_DOMAINS);
			const path = random.pick(EXTERNAL_PATHS);
			note.externalLinks.push({
				label: random.pick(EXTERNAL_LABELS),
				url: `https://${domain}/${path}/${pathBase}-${index + 1}`
			});
		}
	});
}

function assignAttachments(pageNotes, journalNotes, profile, random) {
	const attachmentsProfile = profile.attachments;
	const pagePool = [...pageNotes].sort((a, b) => b.target - a.target).slice(0, 40);
	const pageImageNotes = random.sample(
		pagePool,
		Math.min(attachmentsProfile.pageNotes, pagePool.length)
	);

	const journalPool = journalNotes.filter((note) => note.target > 300);
	const journalFallback =
		journalPool.length >= attachmentsProfile.journalNotes ? journalPool : journalNotes;
	const journalImageNotes = random.sample(
		journalFallback,
		Math.min(attachmentsProfile.journalNotes, journalFallback.length)
	);

	const imageNotes = [...pageImageNotes, ...journalImageNotes];
	const sizes = quantileValues(attachmentsProfile.count, {
		...attachmentsProfile.sizes,
		sum: attachmentsProfile.totalBytes
	});

	const attachments = sizes.map((size, index) => {
		const bytes = makePngOfSize(size, random);
		const id = uuid(random);
		const filename = `dish-${String(index + 1).padStart(2, '0')}.png`;
		const createdAt = timestamp(
			isoFromDate(random.pick(pageNotes).createdAt),
			random.int(8, 20),
			random.int(0, 59)
		);

		return {
			id,
			filename,
			mime: 'image/png',
			size: bytes.length,
			hash: createHash('sha256').update(bytes).digest('hex'),
			createdAt,
			bytes
		};
	});

	const htmlNotes = new Set(
		pageImageNotes.slice(0, Math.min(profile.content.notesWithHtml, pageImageNotes.length))
	);
	for (const note of htmlNotes) note.features.html = true;

	const twoImageCount = Math.max(0, attachments.length - imageNotes.length);
	const twoImageNotes = new Set(random.sample(imageNotes, twoImageCount));

	let attachmentIndex = 0;
	for (const note of imageNotes) {
		const howMany = twoImageNotes.has(note) ? 2 : 1;
		note.attachmentIds = attachments
			.slice(attachmentIndex, attachmentIndex + howMany)
			.map((attachment) => attachment.id);
		attachmentIndex += howMany;
	}

	// Any rounding leftovers still belong to a real Note.
	if (attachmentIndex < attachments.length && imageNotes.length > 0) {
		const note = imageNotes[imageNotes.length - 1];
		note.attachmentIds.push(
			...attachments.slice(attachmentIndex).map((attachment) => attachment.id)
		);
	}

	return attachments;
}

function buildMarkdown(note, attachments, random) {
	const byId = new Map(attachments.map((attachment) => [attachment.id, attachment]));
	const headParts = [];
	const tailParts = [];

	const tagLine = note.tags.map((tag) => `#${tag}`).join(' ');
	if (note.kind === 'page') {
		headParts.push(tagLine ? `# ${note.title}\n\n${tagLine}` : `# ${note.title}`);
	} else if (tagLine) {
		headParts.push(tagLine);
	}

	const images = note.attachmentIds
		.map((id) => byId.get(id))
		.filter(Boolean)
		.map((attachment) => {
			const path = `attachments/${attachment.id}/${attachment.filename}`;
			return note.features.html
				? `<img src="${path}" alt="Dish photo" width="640">`
				: `![Dish photo](${path})`;
		});

	if (images.length > 0) headParts.push(images.join('\n\n'));

	if (note.features.mermaid) {
		tailParts.push(
			'## Method\n\n```mermaid\nflowchart TD\n  A[Prep] --> B[Cook]\n  B --> C[Serve]\n```'
		);
	}

	if (note.features.code) {
		tailParts.push('## Timer\n\n```text\nPrep 15 min\nCook 35 min\nRest 10 min\n```');
	}

	if (note.features.table) {
		tailParts.push(
			'## Ingredients\n\n| Ingredient | Amount |\n| --- | --- |\n| Olive oil | 2 tbsp |\n| Garlic | 3 cloves |\n| Lemon | 1 |'
		);
	}

	if (note.tasks.length > 0) {
		const lines = note.tasks.map(taskLine);
		tailParts.push(`## Tasks\n\n${lines.join('\n')}`);
	}

	if (note.internalLinks.length > 0) {
		const lines = note.internalLinks.map(
			({ target }) => `[${target.title}](/notes/${target.slug})`
		);
		tailParts.push(`## Related\n\n${lines.join('\n')}`);
	}

	if (note.externalLinks.length > 0) {
		const lines = note.externalLinks.map(({ label, url }) => `[${label}](${url})`);
		tailParts.push(`## Sources\n\n${lines.join('\n')}`);
	}

	const headLength = headParts.join('\n\n').length;
	const tailLength = tailParts.join('\n\n').length;
	const separatorLength = (headParts.length > 0 ? 2 : 0) + (tailParts.length > 0 ? 2 : 0);
	const fillerLength = note.target - headLength - tailLength - separatorLength - 1;
	const filler = fillerLength > 0 ? fillText(fillerLength, random, note.kind) : '';
	const parts = [...headParts, filler, ...tailParts].filter(Boolean);
	let markdown = `${parts.join('\n\n')}\n`;

	const difference = note.target - markdown.length;
	if (difference > 0) {
		markdown = `${markdown.slice(0, -1)}${' '.repeat(difference)}\n`;
	}

	return markdown;
}

function taskLine(task) {
	const marker = task.checked ? '- [x]' : '- [ ]';
	const tokens = [
		task.dueDate ? `@due(${task.dueDate})` : '',
		task.completedDate ? `@completed(${task.completedDate})` : ''
	].filter(Boolean);

	return `${marker} ${task.text}${tokens.length > 0 ? ` ${tokens.join(' ')}` : ''}`;
}

function fillText(length, random, kind) {
	if (length <= 0) return '';

	let text = '';
	while (text.length < length) {
		const remaining = length - text.length;

		if (remaining < 80) {
			const separator = text.length > 0 ? 2 : 0;
			const bodyLength = remaining - separator;
			if (bodyLength <= 0) {
				text += ' '.repeat(remaining);
				break;
			}
			text += `${text.length > 0 ? '\n\n' : ''}${padToLength(
				makeSentence(random, kind),
				bodyLength
			)}`;
			break;
		}

		const separator = text.length > 0 ? 2 : 0;
		const paragraphLength = Math.min(remaining - separator, random.int(180, 650));
		const paragraph = makeParagraph(random, kind, Math.max(40, paragraphLength));
		text += `${text.length > 0 ? '\n\n' : ''}${paragraph}`;
	}

	if (text.length < length) text += ' '.repeat(length - text.length);
	if (text.length > length) text = text.slice(0, length);
	return text;
}

function makeParagraph(random, kind, maxLength) {
	let text = '';

	for (let index = 0; index < 8; index += 1) {
		const sentence = makeSentence(random, kind);
		const separator = text.length > 0 ? ' ' : '';
		if (text.length + separator.length + sentence.length > maxLength) break;
		text += `${separator}${sentence}`;
		if (text.length >= maxLength * 0.65 && random.chance(0.35)) break;
	}

	if (!text) text = makeSentence(random, kind);
	return padToLength(text, maxLength);
}

function makeSentence(random, kind) {
	if (kind === 'journal') {
		return random.pick([...JOURNAL_SENTENCES, ...TAG_LINES]);
	}

	return random.pick([...PAGE_SENTENCES, ...TAG_LINES]);
}

function padToLength(value, length) {
	if (value.length >= length) {
		const clipped = value.slice(0, length);
		const boundary = clipped.lastIndexOf(' ');
		const base = boundary > length * 0.6 ? clipped.slice(0, boundary) : clipped;
		return base + ' '.repeat(Math.max(0, length - base.length));
	}

	return value + ' '.repeat(length - value.length);
}

function validateDataset(notes, attachments) {
	const ids = new Set();
	const slugs = new Set();
	const journalDates = new Set();
	const attachmentIds = new Set();

	for (const note of notes) {
		if (ids.has(note.id)) throw new Error(`Duplicate Note id ${note.id}`);
		ids.add(note.id);

		if (note.kind === 'page') {
			if (!note.slug) throw new Error(`Page Note ${note.id} has no slug`);
			if (slugs.has(note.slug)) throw new Error(`Duplicate slug ${note.slug}`);
			slugs.add(note.slug);
		} else {
			if (!note.journalDate) throw new Error(`Journal Entry ${note.id} has no date`);
			if (journalDates.has(note.journalDate)) {
				throw new Error(`Duplicate Journal Date ${note.journalDate}`);
			}
			journalDates.add(note.journalDate);
		}

		for (const date of [note.createdAt, note.updatedAt]) {
			if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
				throw new Error(`Note ${note.id} has an invalid date`);
			}
		}
	}

	for (const attachment of attachments) {
		if (attachmentIds.has(attachment.id)) {
			throw new Error(`Duplicate attachment id ${attachment.id}`);
		}
		attachmentIds.add(attachment.id);
		if (!(attachment.bytes instanceof Uint8Array)) {
			throw new Error(`Attachment ${attachment.id} has no bytes`);
		}
		if (attachment.bytes.length !== attachment.size) {
			throw new Error(`Attachment ${attachment.id} size does not match its bytes`);
		}
	}

	for (const note of notes) {
		for (const { target } of note.internalLinks) {
			if (target.kind !== 'page' || !target.slug) {
				throw new Error(`Internal link from Note ${note.id} has an invalid target`);
			}
		}
		for (const id of note.attachmentIds) {
			if (!attachmentIds.has(id)) {
				throw new Error(`Note ${note.id} references a missing attachment`);
			}
		}
	}
}

function buildSummary({ profile, seed, notes, attachments, importBatches, today }) {
	const pageNotes = notes.filter((note) => note.kind === 'page');
	const journalNotes = notes.filter((note) => note.kind === 'journal');
	const taskCounts = notes.filter((note) => note.tasks.length > 0).map((note) => note.tasks.length);
	const allTasks = notes.flatMap((note) => note.tasks);

	const tagCounts = new Map();
	for (const note of notes) {
		for (const tag of note.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
	}

	const internalLinks = notes.flatMap((note) =>
		note.internalLinks.map((link) => ({ source: note, target: link.target }))
	);
	const externalLinks = notes.flatMap((note) => note.externalLinks);
	const targetSources = new Map();
	for (const { source, target } of internalLinks) {
		if (source === target) continue;
		const sources = targetSources.get(target) ?? new Set();
		sources.add(source);
		targetSources.set(target, sources);
	}
	const fanout = [...targetSources.values()].map((sources) => sources.size);
	const linksPerNote = notes
		.filter((note) => note.internalLinks.length > 0)
		.map((note) => note.internalLinks.length);

	const created = notes.map((note) => note.createdAt.getTime());
	const updated = notes.map((note) => note.updatedAt.getTime());
	const journalDates = journalNotes.map((note) => note.journalDate).sort();
	const journalSpanDays =
		journalDates.length === 0
			? 0
			: dayNumber(journalDates[journalDates.length - 1]) - dayNumber(journalDates[0]) + 1;

	const completed = allTasks.filter((task) => task.checked).length;
	const inJournals = journalNotes.flatMap((note) => note.tasks).length;

	return {
		profile: profile.name,
		seed,
		notes: {
			total: notes.length,
			pages: pageNotes.length,
			journals: journalNotes.length,
			active: notes.length,
			trashed: 0,
			bookmarked: notes.filter((note) => note.bookmarked).length,
			importBatches: importBatches.length,
			markdownChars: summariseNumbers(notes.map((note) => note.markdown.length)),
			pageMarkdownChars: summariseNumbers(pageNotes.map((note) => note.markdown.length)),
			journalMarkdownChars: summariseNumbers(journalNotes.map((note) => note.markdown.length))
		},
		dates: {
			earliestCreatedAt: new Date(Math.min(...created)).toISOString(),
			latestCreatedAt: new Date(Math.max(...created)).toISOString(),
			earliestUpdatedAt: new Date(Math.min(...updated)).toISOString(),
			latestUpdatedAt: new Date(Math.max(...updated)).toISOString(),
			earliestJournalDate: journalDates[0] ?? null,
			latestJournalDate: journalDates[journalDates.length - 1] ?? null,
			journalSpanDays,
			journalCoverage: journalSpanDays > 0 ? journalDates.length / journalSpanDays : 0
		},
		tasks: {
			total: allTasks.length,
			open: allTasks.length - completed,
			completed,
			withDueDate: allTasks.filter((task) => task.dueDate).length,
			withCompletedDate: allTasks.filter((task) => task.completedDate).length,
			withPlannedDay: inJournals,
			openOverdue: allTasks.filter((task) => !task.checked && task.dueDate && task.dueDate < today)
				.length,
			openCarriedOver: allTasks.filter(
				(task) =>
					!task.checked &&
					!task.dueDate &&
					task.completedDate === undefined &&
					task.plannedDay !== undefined &&
					task.plannedDay < today
			).length,
			notesWithTasks: taskCounts.length,
			perNote: summariseNumbers(taskCounts)
		},
		tags: {
			unique: tagCounts.size,
			notesWithTags: notes.filter((note) => note.tags.length > 0).length,
			assignments: notes.reduce((total, note) => total + note.tags.length, 0),
			singleUse: [...tagCounts.values()].filter((count) => count === 1).length,
			perNote: summariseNumbers(
				notes.filter((note) => note.tags.length > 0).map((note) => note.tags.length)
			),
			usage: summariseNumbers([...tagCounts.values()]),
			topCounts: [...tagCounts.values()].sort((a, b) => b - a).slice(0, 10)
		},
		links: {
			internal: internalLinks.length,
			external: externalLinks.length,
			unresolved: 0,
			notesWithLinks: linksPerNote.length,
			uniqueTargets: new Set(internalLinks.map((link) => targetKey(link.target))).size,
			resolvedTargets: new Set(internalLinks.map((link) => targetKey(link.target))).size,
			targetFanout: summariseNumbers(fanout),
			topTargetCounts: [...fanout].sort((a, b) => b - a).slice(0, 10),
			notesWithBacklinks: targetSources.size,
			perNote: summariseNumbers(linksPerNote)
		},
		attachments: {
			count: attachments.length,
			totalBytes: attachments.reduce((total, attachment) => total + attachment.size, 0),
			uniqueHashes: new Set(attachments.map((attachment) => attachment.hash)).size,
			duplicateHashes: 0,
			referenced: attachments.filter((attachment) =>
				notes.some((note) => note.attachmentIds.includes(attachment.id))
			).length,
			referencedBytes: attachments
				.filter((attachment) => notes.some((note) => note.attachmentIds.includes(attachment.id)))
				.reduce((total, attachment) => total + attachment.size, 0),
			orphaned: 0,
			missingReferences: 0,
			notesWithAttachments: notes.filter((note) => note.attachmentIds.length > 0).length,
			sizes: summariseNumbers(attachments.map((attachment) => attachment.size))
		},
		content: {
			notesWithFencedCode: notes.filter((note) => note.features.mermaid || note.features.code)
				.length,
			notesWithTables: notes.filter((note) => note.features.table).length,
			notesWithMermaid: notes.filter((note) => note.features.mermaid).length,
			notesWithImages: notes.filter((note) => note.attachmentIds.length > 0).length,
			notesWithHtml: notes.filter((note) => note.features.html).length
		}
	};
}

function targetKey(target) {
	return target.slug ?? target.journalDate;
}
