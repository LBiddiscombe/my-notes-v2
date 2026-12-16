import { type Completion, CompletionContext, snippetCompletion } from '@codemirror/autocomplete';
import { todayISO } from '#lib/utils/date';

export function wysiwygCompletions(context: CompletionContext) {
	const word = context.matchBefore(/(?:^|\s)\/[^\s]*$/);
	if (!word) return null;

	const before = context.state.sliceDoc(0, context.pos);
	if ((before.match(/```/g)?.length ?? 0) % 2 === 1) return null;

	const slashIndex = word.text.lastIndexOf('/');
	const from = word.from + slashIndex;

	const options: Completion[] = [
		snippetCompletion('# ${Heading}', {
			label: '/h1',
			displayLabel: 'Heading 1',
			detail: '#'
		}),
		snippetCompletion('## ${Heading}', {
			label: '/h2',
			displayLabel: 'Heading 2',
			detail: '##'
		}),
		snippetCompletion('### ${Heading}', {
			label: '/h3',
			displayLabel: 'Heading 3',
			detail: '###'
		}),
		snippetCompletion('- ${item}', {
			label: '/bullet',
			displayLabel: 'Bullet list',
			detail: '- item'
		}),
		snippetCompletion('1. ${item}', {
			label: '/numbered',
			displayLabel: 'Numbered list',
			detail: '1. item'
		}),
		snippetCompletion('- [ ] ${task}', {
			label: '/task',
			displayLabel: 'Task',
			detail: '- [ ] task'
		}),
		{
			label: '/image',
			displayLabel: 'Upload image',
			detail: 'PNG, JPEG, GIF, WebP',
			apply: (view, _completion, from, to) => {
				view.dispatch({ changes: { from, to } });
				view.dom.dispatchEvent(
					new CustomEvent('my-notes:attach', { bubbles: true, detail: 'image' })
				);
			}
		},
		{
			label: '/file',
			displayLabel: 'Upload file',
			detail: 'PDF or any file',
			apply: (view, _completion, from, to) => {
				view.dispatch({ changes: { from, to } });
				view.dom.dispatchEvent(
					new CustomEvent('my-notes:attach', { bubbles: true, detail: 'file' })
				);
			}
		},
		snippetCompletion('> ${quote}', {
			label: '/quote',
			displayLabel: 'Blockquote',
			detail: '> quote'
		}),
		snippetCompletion('```${language}\n${code}\n```', {
			label: '/code',
			displayLabel: 'Code block',
			detail: '```'
		}),
		snippetCompletion('```mermaid\ngraph ${LR}\n${A --> B}\n```\n', {
			label: '/mermaid',
			displayLabel: 'Mermaid diagram',
			detail: '```mermaid'
		}),
		{
			label: '/whiteboard',
			displayLabel: 'Whiteboard (experimental)',
			detail: 'Draw a diagram',
			apply: (view, _completion, from, to) => {
				view.dispatch({ changes: { from, to }, selection: { anchor: from } });
				view.dom.dispatchEvent(
					new CustomEvent('my-notes:whiteboard', { bubbles: true, detail: { at: from } })
				);
			}
		},
		snippetCompletion('| ${Col1} | ${Col2} |\n| - | - |\n| ${row1} | ${row2} |\n', {
			label: '/table 2',
			displayLabel: 'Table, 2 columns',
			detail: '| Col1 | Col2 |'
		}),
		snippetCompletion(
			'| ${Col1} | ${Col2} | ${Col3} |\n| - | - | - |\n| ${row1} | ${row2} | ${row3} |\n',
			{
				label: '/table 3',
				displayLabel: 'Table, 3 columns',
				detail: '| Col1 | Col2 | Col3 |'
			}
		),
		snippetCompletion('[${title}](${url})', {
			label: '/link',
			displayLabel: 'Link',
			detail: '[title](url)'
		}),
		snippetCompletion('---\n', {
			label: '/divider',
			displayLabel: 'Divider',
			detail: '---'
		}),
		snippetCompletion(todayISO(), {
			label: '/date',
			displayLabel: 'Date',
			detail: todayISO()
		})
	];

	return { from, options };
}
