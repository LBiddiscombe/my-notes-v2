/**
 * Produces `count` whole numbers whose spread follows a small quantile ladder.
 *
 * The app's stats report gives us min, p50, p90, p99 and max rather than the raw
 * values. A straight line between those anchors overweights the middle and makes
 * the median drift down once the sample is scaled to the real total.
 *
 * Instead, when `sum` is supplied we search for a convex curve between p50 and
 * p90 so the sample mean matches the real mean while the anchors stay put. The
 * result is a long-tailed sample with the right total.
 */
export function quantileValues(count, options) {
	const { min, p50, p90, p99, max, sum } = options;

	if (count <= 0) return [];
	if (count === 1) return [Math.round(sum ?? p50)];

	let exponent = 1;

	if (sum !== undefined) {
		const targetMean = sum / count;
		let low = 0.5;
		let high = 12;

		for (let iteration = 0; iteration < 36; iteration += 1) {
			const middle = (low + high) / 2;
			const mean = average(generate(middle));
			if (mean > targetMean) low = middle;
			else high = middle;
			exponent = middle;
		}
	}

	const values = generate(exponent);

	for (let index = 0; index < values.length; index += 1) {
		values[index] = Math.round(Math.max(min, Math.min(max, values[index])));
	}

	// Keep the anchors honest even after rounding.
	values[0] = min;
	values[values.length - 1] = max;

	if (sum !== undefined) adjustSum(values, sum, min, max);
	return values;

	function generate(curve) {
		const result = [];

		for (let index = 0; index < count; index += 1) {
			const fraction = (index + 0.5) / count;
			result.push(inverseQuantile(fraction, { min, p50, p90, p99, max }, curve));
		}

		return result;
	}
}

function inverseQuantile(fraction, anchors, exponent) {
	const { min, p50, p90, p99, max } = anchors;

	if (fraction <= 0.5) return min + (p50 - min) * (fraction / 0.5);
	if (fraction <= 0.9) {
		return p50 + (p90 - p50) * Math.pow((fraction - 0.5) / 0.4, exponent);
	}
	if (fraction <= 0.99) return p90 + (p99 - p90) * ((fraction - 0.9) / 0.09);
	return p99 + (max - p99) * ((fraction - 0.99) / 0.01);
}

function average(values) {
	return values.reduce((total, value) => total + value, 0) / values.length;
}

function adjustSum(values, target, min, max) {
	let difference = target - values.reduce((total, value) => total + value, 0);

	while (difference !== 0) {
		let changed = false;

		if (difference > 0) {
			for (let index = values.length - 1; index >= 0 && difference > 0; index -= 1) {
				if (values[index] < max) {
					values[index] += 1;
					difference -= 1;
					changed = true;
				}
			}
		} else {
			for (let index = values.length - 1; index >= 0 && difference < 0; index -= 1) {
				if (values[index] > min) {
					values[index] -= 1;
					difference += 1;
					changed = true;
				}
			}
		}

		if (!changed) break;
	}
}

/** A compact summary used by the generator's own report. */
export function summariseNumbers(values) {
	if (values.length === 0) {
		return { count: 0, sum: 0, min: 0, max: 0, mean: 0, p50: 0, p90: 0, p99: 0 };
	}

	const sorted = [...values].sort((a, b) => a - b);
	const sum = values.reduce((total, value) => total + value, 0);

	return {
		count: values.length,
		sum,
		min: sorted[0],
		max: sorted[sorted.length - 1],
		mean: sum / values.length,
		p50: sorted[percentileIndex(sorted.length, 0.5)],
		p90: sorted[percentileIndex(sorted.length, 0.9)],
		p99: sorted[percentileIndex(sorted.length, 0.99)]
	};
}

function percentileIndex(length, fraction) {
	return Math.min(length - 1, Math.max(0, Math.ceil(fraction * length) - 1));
}
