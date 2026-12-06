/**
 * Generates the PWA icons and favicon from the same simple notebook drawing.
 * Run with `node scripts/generate-icons.mjs` after changing the artwork.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.join(process.cwd(), 'static', 'icons');
const PUBLIC_DIR = path.join(process.cwd(), 'static');

const COLORS = {
	background: [28, 25, 23, 255],
	page: [250, 250, 249, 255],
	title: [28, 25, 23, 255],
	line: [168, 162, 158, 255],
	accent: [249, 115, 22, 255]
};

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
	<rect width="512" height="512" rx="112" fill="#1c1917"/>
	<rect x="112" y="88" width="288" height="336" rx="22" fill="#fafaf9"/>
	<path d="M304 88h40v108l-20-24-20 24z" fill="#f97316"/>
	<rect x="160" y="156" width="112" height="24" rx="12" fill="#1c1917"/>
	<rect x="160" y="222" width="144" height="16" rx="8" fill="#a8a29e"/>
	<rect x="160" y="268" width="144" height="16" rx="8" fill="#a8a29e"/>
	<rect x="160" y="314" width="104" height="16" rx="8" fill="#a8a29e"/>
</svg>
`;

/** @param {number} value */
function crc32(value) {
	let crc = 0xffffffff;
	for (let i = 0; i < value.length; i += 1) {
		crc ^= value[i];
		for (let bit = 0; bit < 8; bit += 1) {
			crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
		}
	}
	return (crc ^ 0xffffffff) >>> 0;
}

/** @param {number} length */
function chunk(type, data) {
	const typeBytes = Buffer.from(type, 'ascii');
	const payload = Buffer.concat([typeBytes, data]);
	const lengthBytes = Buffer.alloc(4);
	lengthBytes.writeUInt32BE(data.length, 0);
	const crcBytes = Buffer.alloc(4);
	crcBytes.writeUInt32BE(crc32(payload), 0);
	return Buffer.concat([lengthBytes, payload, crcBytes]);
}

/**
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array} rgba
 */
function encodePng(width, height, rgba) {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8;
	header[9] = 6;
	header[10] = 0;
	header[11] = 0;
	header[12] = 0;

	const stride = width * 4;
	const raw = Buffer.alloc((stride + 1) * height);
	for (let y = 0; y < height; y += 1) {
		raw[y * (stride + 1)] = 0;
		Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
	}

	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk('IHDR', header),
		chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
		chunk('IEND', Buffer.alloc(0))
	]);
}

/** @param {number} px @param {number} py @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r */
function insideRoundedRect(px, py, x, y, w, h, r) {
	if (px < x || py < y || px > x + w || py > y + h) return false;
	const cx = Math.min(Math.max(px, x + r), x + w - r);
	const cy = Math.min(Math.max(py, y + r), y + h - r);
	const dx = px - cx;
	const dy = py - cy;
	return dx * dx + dy * dy <= r * r;
}

/** @param {number} px @param {number} py @param {number[][]} points */
function insidePolygon(px, py, points) {
	let inside = false;
	for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
		const [xi, yi] = points[i];
		const [xj, yj] = points[j];
		if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
			inside = !inside;
		}
	}
	return inside;
}

/**
 * Draws at 4x resolution and downsamples for crisp antialiased edges.
 * @param {number} size
 * @param {{ fullBleed?: boolean }} [options]
 */
function render(size, options = {}) {
	const scale = 4;
	const canvas = size * scale;
	const pixels = new Uint8Array(canvas * canvas * 4);

	/** @param {number} px @param {number} py @param {number[]} color */
	function set(px, py, color) {
		if (px < 0 || py < 0 || px >= canvas || py >= canvas) return;
		const index = (py * canvas + px) * 4;
		pixels[index] = color[0];
		pixels[index + 1] = color[1];
		pixels[index + 2] = color[2];
		pixels[index + 3] = color[3];
	}

	/** @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r @param {number[]} color */
	function roundedRect(x, y, w, h, r, color) {
		const x0 = Math.floor(x * scale);
		const y0 = Math.floor(y * scale);
		const x1 = Math.ceil((x + w) * scale);
		const y1 = Math.ceil((y + h) * scale);
		for (let py = y0; py < y1; py += 1) {
			for (let px = x0; px < x1; px += 1) {
				if (
					insideRoundedRect(
						px + 0.5,
						py + 0.5,
						x * scale,
						y * scale,
						w * scale,
						h * scale,
						r * scale
					)
				) {
					set(px, py, color);
				}
			}
		}
	}

	/** @param {number[][]} points @param {number[]} color */
	function polygon(points, color) {
		const xs = points.map(([x]) => x * scale);
		const ys = points.map(([, y]) => y * scale);
		const x0 = Math.floor(Math.min(...xs));
		const y0 = Math.floor(Math.min(...ys));
		const x1 = Math.ceil(Math.max(...xs));
		const y1 = Math.ceil(Math.max(...ys));
		for (let py = y0; py < y1; py += 1) {
			for (let px = x0; px < x1; px += 1) {
				if (
					insidePolygon(
						px + 0.5,
						py + 0.5,
						points.map(([x, y]) => [x * scale, y * scale])
					)
				) {
					set(px, py, color);
				}
			}
		}
	}

	const fullBleed = options.fullBleed ?? false;
	const foregroundScale = fullBleed ? 0.82 : 1;

	/** @param {number} value */
	const fx = (value) => 256 + (value - 256) * foregroundScale;
	/** @param {number} value */
	const fy = (value) => 256 + (value - 256) * foregroundScale;

	if (fullBleed) {
		roundedRect(0, 0, size, size, 0, COLORS.background);
	} else {
		roundedRect(0, 0, size, size, size * 0.22, COLORS.background);
	}

	roundedRect(fx(112), fy(88), 288 * foregroundScale, 336 * foregroundScale, 22, COLORS.page);
	polygon(
		[
			[fx(304), fy(88)],
			[fx(344), fy(88)],
			[fx(344), fy(196)],
			[fx(324), fy(172)],
			[fx(304), fy(196)]
		],
		COLORS.accent
	);
	roundedRect(fx(160), fy(156), 112 * foregroundScale, 24, 12, COLORS.title);
	roundedRect(fx(160), fy(222), 144 * foregroundScale, 16, 8, COLORS.line);
	roundedRect(fx(160), fy(268), 144 * foregroundScale, 16, 8, COLORS.line);
	roundedRect(fx(160), fy(314), 104 * foregroundScale, 16, 8, COLORS.line);

	// Downsample onto the final size.
	const output = new Uint8Array(size * size * 4);
	const samples = scale * scale;
	for (let y = 0; y < size; y += 1) {
		for (let x = 0; x < size; x += 1) {
			let r = 0;
			let g = 0;
			let b = 0;
			let a = 0;
			for (let sy = 0; sy < scale; sy += 1) {
				for (let sx = 0; sx < scale; sx += 1) {
					const source = ((y * scale + sy) * canvas + (x * scale + sx)) * 4;
					const alpha = pixels[source + 3] / 255;
					r += pixels[source] * alpha;
					g += pixels[source + 1] * alpha;
					b += pixels[source + 2] * alpha;
					a += alpha;
				}
			}
			const target = (y * size + x) * 4;
			output[target] = a > 0 ? Math.round(r / a) : 0;
			output[target + 1] = a > 0 ? Math.round(g / a) : 0;
			output[target + 2] = a > 0 ? Math.round(b / a) : 0;
			output[target + 3] = Math.round((a / samples) * 255);
		}
	}

	return output;
}

fs.mkdirSync(OUT_DIR, { recursive: true });

fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.svg'), SVG);

for (const [name, size, fullBleed] of [
	['icon-192.png', 192, false],
	['icon-512.png', 512, false],
	['icon-maskable-512.png', 512, true],
	['apple-touch-icon.png', 180, true]
]) {
	fs.writeFileSync(path.join(OUT_DIR, name), encodePng(size, size, render(size, { fullBleed })));
}

console.log('Generated PWA icons in static/icons and static/favicon.svg');
