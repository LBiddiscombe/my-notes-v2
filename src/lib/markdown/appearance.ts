import { tags as t, tagHighlighter, type Tag } from '@lezer/highlight';

/**
 * The Rendering Contract's code palette.
 *
 * One class list feeds both surfaces: the editor builds its HighlightStyle
 * from the same entries the Read-only Render highlights with. The classes
 * themselves live in appearance.css.
 */
interface CodeTagStyle {
	tags: Tag | readonly Tag[];
	className: string;
}

export const codeTagStyles: CodeTagStyle[] = [
	{ tags: t.comment, className: 'md-code-comment' },
	{ tags: [t.string, t.special(t.brace), t.regexp], className: 'md-code-string' },
	{
		tags: [
			t.className,
			t.definition(t.propertyName),
			t.function(t.variableName),
			t.function(t.definition(t.variableName)),
			t.definition(t.typeName)
		],
		className: 'md-code-definition'
	},
	{ tags: [t.number, t.bool, t.null], className: 'md-code-number' },
	{ tags: [t.keyword, t.operator], className: 'md-code-keyword' },
	{ tags: [t.definitionKeyword, t.modifier], className: 'md-code-modifier' },
	{ tags: [t.variableName, t.self], className: 'md-code-variable' },
	{ tags: [t.angleBracket, t.tagName, t.typeName, t.propertyName], className: 'md-code-tag' },
	{ tags: t.derefOperator, className: 'md-code-deref' },
	{ tags: t.attributeName, className: 'md-code-attribute' },
	{ tags: [t.labelName, t.contentSeparator], className: 'md-code-label' }
];

/** Tag/class pairs for the editor's HighlightStyle. */
export const editorCodeStyles = codeTagStyles.map(({ tags, className }) => ({
	tag: tags,
	class: className
}));

/** The same classes, ready for static highlighting in the Read-only Render. */
export const staticCodeHighlighter = tagHighlighter(
	codeTagStyles.map(({ tags, className }) => ({ tag: tags, class: className }))
);
