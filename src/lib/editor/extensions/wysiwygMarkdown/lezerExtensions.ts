import type { InlineContext, MarkdownConfig } from '@lezer/markdown';
import { parseTaskDateToken } from '#lib/utils/taskDates';

const MarkDelim = { resolve: 'Mark', mark: 'MarkMark' };

export const Mark: MarkdownConfig = {
	defineNodes: ['Mark', 'MarkMark'],
	parseInline: [
		{
			name: 'Mark',
			parse(ctx: InlineContext, next: number, pos: number) {
				const char = ctx.char(pos + 1);
				if (next !== 61 /* '=' */ || char !== 61) {
					return -1;
				}

				return ctx.addDelimiter(MarkDelim, pos, pos + 2, true, true);
			}
		}
	]
};

/**
 * A Due Date or Completed Date token. Parsing it as an inline node means the
 * editor can render a chip for it and still leave it alone inside code spans.
 */
export const TaskDate: MarkdownConfig = {
	defineNodes: ['TaskDate'],
	parseInline: [
		{
			name: 'TaskDate',
			parse(ctx: InlineContext, next: number, pos: number) {
				if (next !== 64 /* '@' */) return -1;

				const token = parseTaskDateToken(ctx.slice(pos, ctx.end));
				if (!token) return -1;

				return ctx.addElement(ctx.elt('TaskDate', pos, pos + token.raw.length));
			}
		}
	]
};
