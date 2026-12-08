# One Rendering Contract, two Markdown engines

v2 edits Markdown in CodeMirror and also renders it statically for past Journal days, print and export. The two engines drifted in typography, spacing, code colouring and inline code treatment because each owned its own styles. Decision: keep both engines, but introduce one **Rendering Contract** that owns shared tokens and the renderers for complex nodes, promote the better treatment per element, and enforce parity with a structural Playwright test. `@tailwindcss/typography` is replaced by a contract-owned stylesheet so its defaults cannot leak back in.

**Considered options:** collapse to one engine (rejected: CodeMirror only mounts visible lines, so printing needs a static render, and the windowed Journal depends on a single live editor); a real rich-text editor storing HTML (rejected: contradicts ADR-0001 and reintroduces lock-in); keep `prose` and patch differences as found (rejected: plugin defaults are the source of the drift).

**Consequences:** every new Markdown element must ship with contract rules and a parity assertion, and the editor keeps its editing-only affordances (raw syntax under the cursor, the code Copy button) outside the contract.
