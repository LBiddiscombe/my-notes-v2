type Mermaid = (typeof import('mermaid'))['default'];

type Appearance = 'light' | 'dark';

interface Diagram {
	container: HTMLElement;
	code: string;
	appearance?: Appearance;
}

// Mermaid's neutral palette is tuned for a white page: pale nodes with dark
// outlines. On the dark theme that reads as glare, so the same structural theme
// is re-filled with the app's stone scale instead.
const DARK_THEME_VARIABLES = {
	background: '#0c0a09',
	primaryColor: '#292524',
	mainBkg: '#292524',
	nodeBkg: '#292524',
	primaryBorderColor: '#57534e',
	nodeBorder: '#57534e',
	border1: '#57534e',
	primaryTextColor: '#e7e5e4',
	textColor: '#e7e5e4',
	lineColor: '#a8a29e',
	defaultLinkColor: '#a8a29e',
	arrowheadColor: '#a8a29e',
	edgeLabelBackground: '#0c0a09',
	secondaryColor: '#1c1917',
	secondaryBorderColor: '#44403c',
	secondaryTextColor: '#e7e5e4',
	tertiaryColor: '#1c1917',
	tertiaryBorderColor: '#44403c',
	tertiaryTextColor: '#e7e5e4',
	clusterBkg: '#1c1917',
	clusterBorder: '#44403c',
	titleColor: '#e7e5e4'
};

let mermaidPromise: Promise<Mermaid> | undefined;
let renderCount = 0;
let themeObserver: MutationObserver | undefined;
let printRoots = new Set<HTMLElement>();

const diagrams = new Set<Diagram>();

function getMermaid(): Promise<Mermaid> {
	if (!mermaidPromise) {
		mermaidPromise = import('mermaid').then(({ default: mermaid }) => mermaid);
	}

	return mermaidPromise;
}

function themeAppearance(): Appearance {
	if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') {
		return 'dark';
	}
	return 'light';
}

/** Print views are always white, but the editor behind them keeps the screen theme. */
function appearanceFor(diagram: Diagram): Appearance {
	for (const root of printRoots) {
		if (root.contains(diagram.container)) return 'light';
	}
	return themeAppearance();
}

function initialize(mermaid: Mermaid, appearance: Appearance) {
	mermaid.initialize({
		startOnLoad: false,
		securityLevel: 'strict',
		// A hand-drawn look suits a notebook, and the fixed seed keeps the
		// editor and read-only render pixel-identical.
		look: 'handDrawn',
		handDrawnSeed: 1,
		flowchart: {
			curve: 'basis',
			useMaxWidth: true
		},
		deterministicIds: false,
		theme: 'neutral',
		themeVariables: {
			fontFamily: "'Atkinson Hyperlegible Next Variable', ui-sans-serif, system-ui, sans-serif",
			...(appearance === 'dark' ? DARK_THEME_VARIABLES : {})
		}
	});
}

function showError(container: HTMLElement, error: unknown) {
	const message = error instanceof Error ? error.message : String(error);
	const el = document.createElement('pre');
	el.textContent = `Mermaid parse error: ${message}`;
	el.className = 'md-mermaid-error';
	container.replaceChildren(el);
}

async function renderDiagram(diagram: Diagram): Promise<void> {
	const { container, code } = diagram;

	try {
		const mermaid = await getMermaid();
		// The container is attached by now, so a print root that was registered
		// after the diagram was created still wins over the screen theme.
		const appearance = appearanceFor(diagram);
		initialize(mermaid, appearance);
		await mermaid.parse(code);

		const { svg, bindFunctions } = await mermaid.render(`mermaid-svg-${++renderCount}`, code);

		if (!container.isConnected) {
			diagrams.delete(diagram);
			return;
		}

		// Parse the SVG inside a detached host so a re-render cannot collide with
		// the stale ids of the diagram already in the document.
		const host = document.createElement('div');
		host.innerHTML = svg;
		const svgElement = host.querySelector('svg');
		if (!svgElement) throw new Error('Mermaid returned no SVG');

		svgElement.classList.add('mx-auto', 'h-full');
		container.replaceChildren(svgElement);
		bindFunctions?.(svgElement);
		diagram.appearance = appearance;
	} catch (error) {
		if (container.isConnected) showError(container, error);
		else diagrams.delete(diagram);
	}
}

async function refreshAll(): Promise<void> {
	for (const diagram of [...diagrams]) {
		if (!diagram.container.isConnected) {
			diagrams.delete(diagram);
			continue;
		}
		if (diagram.appearance === appearanceFor(diagram)) continue;
		await renderDiagram(diagram);
	}
}

function watchTheme() {
	if (typeof MutationObserver === 'undefined' || themeObserver) return;

	themeObserver = new MutationObserver(() => {
		void refreshAll();
	});
	themeObserver.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ['data-theme']
	});
}

class MermaidHelper {
	text2SVG(mermaidCode: string): HTMLDivElement {
		const containerElement = document.createElement('div');
		containerElement.className = 'md-mermaid';

		const diagram: Diagram = { container: containerElement, code: this.sanitiseCode(mermaidCode) };
		diagrams.add(diagram);
		watchTheme();
		void renderDiagram(diagram);

		return containerElement;
	}

	/** Renders the diagrams inside a print view on white, leaving the editor untouched. */
	async renderForPrint(root: HTMLElement): Promise<void> {
		printRoots.add(root);
		await refreshAll();
	}

	/** Returns diagrams to the on-screen theme once printing is over. */
	async restoreTheme(): Promise<void> {
		printRoots = new Set();
		await refreshAll();
	}

	/** Renders a diagram on a light background for rich-text copy. */
	async renderToSvg(mermaidCode: string): Promise<string | undefined> {
		const mermaid = await getMermaid();
		const code = this.sanitiseCode(mermaidCode);
		initialize(mermaid, 'light');
		await mermaid.parse(code);
		const { svg } = await mermaid.render(`mermaid-copy-svg-${++renderCount}`, code);
		if (!svg.includes('xmlns=')) {
			return svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
		}
		return svg;
	}

	sanitiseCode(mermaidCode: string) {
		let sanitisedCode = mermaidCode.replace(/\n/g, '\n');
		sanitisedCode = sanitisedCode.replace(/&gt;/g, '>');
		sanitisedCode = sanitisedCode.replace(/&lt;/g, '<');

		return sanitisedCode;
	}
}

export const mermaidHelper = new MermaidHelper();
