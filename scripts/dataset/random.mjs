/**
 * Small seeded PRNG so a dataset is reproducible from a seed.
 * Mulberry32: fast, dependency-free and good enough for fixture generation.
 */
export function createRandom(seed) {
	let state = (Number(seed) || 1) >>> 0;

	function next() {
		state = (state + 0x6d2b79f5) >>> 0;
		let value = state;
		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	}

	return {
		next,
		int(min, max) {
			return Math.floor(next() * (max - min + 1)) + min;
		},
		pick(values) {
			return values[Math.floor(next() * values.length)];
		},
		chance(probability) {
			return next() < probability;
		},
		shuffle(values) {
			const copy = [...values];
			for (let index = copy.length - 1; index > 0; index -= 1) {
				const swap = Math.floor(next() * (index + 1));
				[copy[index], copy[swap]] = [copy[swap], copy[index]];
			}
			return copy;
		},
		sample(values, count) {
			return this.shuffle(values).slice(0, Math.max(0, Math.min(count, values.length)));
		}
	};
}

/** A deterministic UUID-shaped id for attachments and import batches. */
export function uuid(random) {
	const hex = '0123456789abcdef';
	let value = '';

	for (let index = 0; index < 36; index += 1) {
		if (index === 8 || index === 13 || index === 18 || index === 23) {
			value += '-';
		} else if (index === 14) {
			value += '4';
		} else if (index === 19) {
			value += hex[8 + random.int(0, 3)];
		} else {
			value += hex[random.int(0, 15)];
		}
	}

	return value;
}
