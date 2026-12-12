import { deflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CRC_TABLE = buildCrcTable();

/**
 * Generates a valid, deterministic PNG close to `targetBytes`.
 * Random RGB noise is deliberate: it does not compress much, so the backup ZIP
 * remains dominated by attachment bytes the way the real library is.
 */
export function makePngOfSize(targetBytes, random) {
	let scale = 0.75;

	for (let attempt = 0; attempt < 12; attempt += 1) {
		const aspect = random.pick([4 / 3, 3 / 2, 16 / 9, 1]);
		const rawTarget = Math.max(3, Math.floor(targetBytes * scale));
		const height = Math.max(1, Math.round(Math.sqrt(rawTarget / (3 * aspect))));
		const width = Math.max(1, Math.round(height * aspect));
		const png = makePng(width, height, random);

		if (png.length <= targetBytes - 20) return padToSize(png, targetBytes, random);
		scale *= 0.8;
	}

	const fallback = makePng(1, 1, random);
	return fallback.length <= targetBytes - 20 ? padToSize(fallback, targetBytes, random) : fallback;
}

function makePng(width, height, random) {
	const stride = width * 3 + 1;
	const raw = Buffer.alloc(stride * height);

	for (let row = 0; row < height; row += 1) {
		const offset = row * stride;
		raw[offset] = 0;
		for (let column = 0; column < width * 3; column += 1) {
			raw[offset + 1 + column] = random.int(0, 255);
		}
	}

	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8; // bit depth
	header[9] = 2; // colour type: truecolour
	header[10] = 0; // compression
	header[11] = 0; // filter
	header[12] = 0; // interlace

	return Buffer.concat([
		SIGNATURE,
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(raw, { level: 6 })),
		chunk('IEND', Buffer.alloc(0))
	]);
}

function padToSize(png, targetBytes, random) {
	const room = targetBytes - png.length;
	const dataLength = room - 12;
	if (dataLength < 8) return png;

	const keyword = Buffer.from('Comment\0', 'ascii');
	const data = Buffer.alloc(dataLength);
	keyword.copy(data, 0);
	for (let index = keyword.length; index < data.length; index += 1) {
		data[index] = random.int(0, 255);
	}

	const text = chunk('tEXt', data);
	const iendStart = png.length - 12;
	return Buffer.concat([png.subarray(0, iendStart), text, png.subarray(iendStart)]);
}

function chunk(type, data) {
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length, 0);

	const typeBuffer = Buffer.from(type, 'ascii');
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);

	return Buffer.concat([length, typeBuffer, data, crc]);
}

function buildCrcTable() {
	const table = new Uint32Array(256);

	for (let index = 0; index < 256; index += 1) {
		let value = index;
		for (let bit = 0; bit < 8; bit += 1) {
			value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
		}
		table[index] = value >>> 0;
	}

	return table;
}

function crc32(buffer) {
	let crc = 0xffffffff;
	for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
	return (crc ^ 0xffffffff) >>> 0;
}
