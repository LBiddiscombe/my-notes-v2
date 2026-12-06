/** Offsets of every line start, including the first line. */
export function lineStarts(markdown: string): number[] {
	const starts = [0];
	for (let index = 0; index < markdown.length; index += 1) {
		if (markdown[index] === '\n') starts.push(index + 1);
	}
	return starts;
}

export function lineNumberAt(starts: number[], offset: number): number {
	let low = 0;
	let high = starts.length - 1;

	while (low < high) {
		const middle = Math.ceil((low + high) / 2);
		if (starts[middle] <= offset) low = middle;
		else high = middle - 1;
	}

	return low;
}

export function lineStartAt(markdown: string, offset: number): number {
	return markdown.lastIndexOf('\n', Math.max(0, offset - 1)) + 1;
}

/** End of the line's content, excluding a trailing CR. */
export function lineContentEnd(markdown: string, lineStart: number): number {
	const newline = markdown.indexOf('\n', lineStart);
	if (newline === -1) return markdown.length;
	return newline > lineStart && markdown[newline - 1] === '\r' ? newline - 1 : newline;
}

/** End of the line including its line break. */
export function lineBreakEnd(markdown: string, lineStart: number): number {
	const newline = markdown.indexOf('\n', lineStart);
	return newline === -1 ? markdown.length : newline + 1;
}

/** The document's dominant line ending, used for insertions. */
export function documentLineEnding(markdown: string): '\r\n' | '\n' {
	return markdown.includes('\r\n') ? '\r\n' : '\n';
}

export function isAtLineEnd(markdown: string, offset: number): boolean {
	const start = lineStartAt(markdown, offset);
	return lineContentEnd(markdown, start) === offset;
}
