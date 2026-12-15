import { EditorView } from '@codemirror/view';
import { HighlightStyle } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { editorCodeStyles } from '#lib/markdown/appearance';

export const theme = EditorView.theme({
	'&': {
		height: '100%',
		backgroundColor: 'transparent',
		color: 'inherit'
	},

	'&.cm-focused': {
		outline: 'none'
	},

	'.cm-scroller': {
		fontFamily: 'var(--font-body)',
		lineHeight: '1.75',
		overflow: 'auto'
	},

	'.cm-content': {
		maxWidth: 'var(--content-max-width)',
		width: '100%',
		margin: '0 auto',
		padding: '0 1rem 30vh'
	},

	'.cm-line': {
		padding: '0 0.25rem'
	},

	// Heading lines carry the same font metrics, line box and proportional top
	// spacing as the Read-only Render, so switching surfaces does not shift text.
	'.cm-line.cm-heading-1': {
		paddingTop: '1.40625rem',
		fontFamily: 'var(--font-sans)',
		fontSize: '1.875rem',
		lineHeight: '2.25rem',
		'& > span': { lineHeight: 'inherit' }
	},
	'.cm-line.cm-heading-2': {
		paddingTop: '1.125rem',
		fontFamily: 'var(--font-sans)',
		fontSize: '1.5rem',
		lineHeight: '2rem',
		'& > span': { lineHeight: 'inherit' }
	},
	'.cm-line.cm-heading-3': {
		paddingTop: '0.9375rem',
		fontFamily: 'var(--font-sans)',
		fontSize: '1.25rem',
		lineHeight: '1.75rem',
		'& > span': { lineHeight: 'inherit' }
	},
	'.cm-line.cm-heading-4': {
		paddingTop: '0.84375rem',
		fontFamily: 'var(--font-sans)',
		fontSize: '1.125rem',
		lineHeight: '1.75rem',
		'& > span': { lineHeight: 'inherit' }
	},
	'.cm-line.cm-heading-5': {
		paddingTop: '0.75rem',
		fontFamily: 'var(--font-sans)',
		fontSize: '1rem',
		lineHeight: '1.75rem',
		'& > span': { lineHeight: 'inherit' }
	},
	'.cm-line.cm-heading-6': {
		paddingTop: '0.65625rem',
		fontFamily: 'var(--font-sans)',
		fontSize: '0.875rem',
		lineHeight: '1.75rem',
		'& > span': { lineHeight: 'inherit' }
	},

	// A horizontal rule is a 1px line with no line-box padding, matching
	// `.markdown-body hr`.
	'.cm-line.cm-hr-collapsed': {
		position: 'relative',
		height: '0',
		minHeight: '0',
		padding: '0',
		margin: '0',
		lineHeight: '0',
		borderTop: '1px solid var(--md-border)',
		'&::before': {
			content: '""',
			position: 'absolute',
			top: '-0.5rem',
			right: '0',
			bottom: '-0.5rem',
			left: '0'
		}
	},

	'.cm-cursor': {
		borderLeftColor: 'currentColor'
	},

	'.cm-line blockquote': {
		backgroundColor: 'transparent',
		fontStyle: 'italic',
		borderLeft: '0.25rem solid var(--editor-border)',
		padding: '0.25rem 0.75rem',
		margin: '0 0 0 0.25rem',
		display: 'block',
		lineHeight: '1.75',
		'& p': {
			fontWeight: '400',
			fontSize: '1rem'
		}
	},

	// Match the read-only list step (26px per level). Wrapped lines hang under
	// the text after the marker; a negative text indent keeps the first line's
	// raw indentation and marker at the existing edge.
	'.cm-line.cm-list-line': {
		paddingLeft:
			'var(--cm-list-pad, calc(0.25rem + var(--cm-list-depth) * 1.625em + var(--cm-list-hang)))',
		textIndent: 'calc(var(--cm-list-indent) * -0.278em - var(--cm-list-hang))'
	},

	// Rendered block HTML keeps normal whitespace; CodeMirror's break-spaces
	// would otherwise turn the newlines in the markup into 28px line boxes.
	// The zero-height block line would also pass `line-height: 0` into raw
	// HTML, so restore the read-only body line height inside the widget.
	'.cm-renderBlock': {
		whiteSpace: 'normal',
		lineHeight: '1.75'
	},

	// Block widgets are real blocks, so remove the line box that would
	// otherwise add 28px above and below them.
	'.cm-line.cm-block-line, .cm-line.cm-blockquote-line': {
		paddingTop: '0',
		paddingBottom: '0',
		lineHeight: '0',
		'& .cm-widgetBuffer': {
			display: 'none'
		}
	},

	// Link definitions are metadata, so they collapse to zero height like a
	// horizontal rule while the caret is outside them.
	'.cm-line.cm-reference-collapsed': {
		position: 'relative',
		height: '0',
		minHeight: '0',
		padding: '0',
		margin: '0',
		lineHeight: '0',
		'&::before': {
			content: '""',
			position: 'absolute',
			top: '-0.5rem',
			right: '0',
			bottom: '-0.5rem',
			left: '0'
		},
		'& .cm-widgetBuffer': {
			display: 'none'
		}
	},

	'.cm-renderBlock p img': {
		maxWidth: '100%',
		height: 'auto',
		borderRadius: '0.5rem'
	},

	'.cm-tooltip-autocomplete > ul': {
		maxHeight: '21.5rem !important'
	},

	'.cm-completionLabel': {
		lineHeight: '2rem'
	},

	'.cm-completionDetail': {
		color: 'var(--editor-muted)'
	},

	'.cm-completionIcon': {
		marginRight: '0.25rem'
	},

	'.cm-line.cm-codeblock': {
		backgroundColor: 'var(--md-code-bg)',
		color: 'var(--md-code-fg)',
		fontSize: '0.875rem',
		fontFamily: 'var(--font-mono)',
		lineHeight: '1.6',
		caretColor: 'var(--md-code-fg) !important',
		padding: '0 0.75rem',
		margin: '0 0.25rem',
		'&.cm-codeblock-open': {
			borderRadius: '0.5rem 0.5rem 0 0',
			paddingTop: '0.6rem'
		},
		'&.cm-codeblock-close': {
			borderRadius: '0 0 0.5rem 0.5rem',
			paddingBottom: '0.6rem'
		},
		// A one-line block carries both edge classes, so give it all four corners.
		'&.cm-codeblock-open.cm-codeblock-close': {
			borderRadius: '0.5rem'
		},
		'&.cm-codeblock-collapsed': {
			height: '0',
			minHeight: '0',
			paddingTop: '0',
			paddingBottom: '0',
			lineHeight: '0',
			overflow: 'visible'
		}
	},

	'.cm-content .cm-line .cm-code': {
		backgroundColor: 'var(--md-inline-code-bg)',
		color: 'var(--md-inline-code-fg)',
		fontFamily: 'var(--font-mono)',
		fontSize: '0.9em',
		padding: '0.15rem 0.2rem',
		borderRadius: '0.25rem',
		// The syntax span carries its own 0.9em class; keep it at the chip size.
		'& > span': { fontSize: '1em' },
		'&.cm-code-open': {
			borderRadius: '0.25rem 0 0 0.25rem',
			paddingLeft: '0.25rem'
		},
		'&.cm-code-close': {
			borderRadius: '0 0.25rem 0.25rem 0',
			paddingRight: '0.25rem'
		}
	}
});

export const wysiwygStyle = HighlightStyle.define([
	{ tag: t.heading1, class: 'font-heading font-bold text-3xl no-underline!' },
	{ tag: t.heading2, class: 'font-heading font-bold text-2xl no-underline!' },
	{ tag: t.heading3, class: 'font-heading font-bold text-xl no-underline!' },
	{ tag: t.heading4, class: 'font-heading font-semibold text-lg' },
	{ tag: t.heading5, class: 'font-heading font-semibold text-base' },
	{ tag: t.heading6, class: 'font-heading font-semibold text-sm' },
	{ tag: t.link, class: 'font-sans underline decoration-stone-400 underline-offset-2' },
	{ tag: t.emphasis, class: 'italic' },
	{ tag: t.strong, class: 'font-bold' },
	{ tag: t.monospace, class: 'font-mono text-[0.9em]' },
	{ tag: t.content, class: 'font-body' },
	{ tag: t.meta, class: 'text-stone-400' },
	{ tag: t.url, class: 'font-sans' },
	// Code token colours come from the shared Rendering Contract palette.
	...editorCodeStyles
]);
