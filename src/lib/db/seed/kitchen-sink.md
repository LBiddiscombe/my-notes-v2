# Kitchen Sink

A working tour of everything the renderer supports. This is a normal Page Note, so edit it, rename it or delete it when you are done.

> **Try this:** type `/` for the slash menu, `[[` to link a note, and `@` on a task line for a Due Date.

## Headings

### Heading 3

#### Heading 4

## Text styles

**Bold**, _italic_, _**bold italic**_, ~~strikethrough~~, `inline code`, and a [standard link](https://commonmark.org/).

## Lists

- A bullet
  - A nested bullet
- Another bullet

1. An ordered item
2. Another item
   1. A nested ordered item

## Tasks

- [ ] An open task
- [x] A completed task
- [ ] A task due in a week @due({{dueDate}})
- [x] A task completed today @completed({{completedDate}})
- [ ] A parent task
  - [ ] A nested task

## Quotes

> A blockquote can contain **formatting**, `code` and more than one line.
>
> — A sample attribution

## Code

Inline code: `const answer = 42;`.

```ts
export function greet(name: string) {
	return `Hello, ${name}!`;
}
```

## Table

| Feature | Route      |
| ------- | ---------- |
| Notes   | `/notes`   |
| Journal | `/journal` |
| Tasks   | `/tasks`   |

## Divider

---

## Mermaid

```mermaid
flowchart LR
	A[Write Markdown] --> B[Live render]
	B --> C{Looks right?}
	C -- Yes --> D[Keep writing]
	C -- No --> A
```

## Images and files

![A sample image]({{imagePath}})

[Download the sample file]({{filePath}})

Images show a resize handle when you hover; PDFs and other files render as cards.

## Links

- Internal: [Welcome to My Notes](/notes/welcome-to-my-notes)
- Journal: [Open the Journal](/journal)
- External: [CommonMark](https://commonmark.org/)
