type Mermaid = (typeof import('mermaid'))['default'];

let mermaidPromise: Promise<Mermaid> | undefined;

async function getMermaid(): Promise<Mermaid> {
	if (!mermaidPromise) {
		mermaidPromise = import('mermaid').then(({ default: mermaid }) => {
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
					fontFamily: 'ui-sans-serif, system-ui, sans-serif'
				}
			});
			return mermaid;
		});
	}

	return mermaidPromise;
}

class MermaidHelper {
	text2SVG(mermaidCode: string): HTMLDivElement {
		const sanitisedCode = this.sanitiseCode(mermaidCode);

		const containerElement = document.createElement('div');
		containerElement.className = 'md-mermaid';

		getMermaid()
			.then(async (mermaid) => {
				await mermaid.parse(sanitisedCode);
				const mermaidId = 'mermaid-svg-' + Date.now();
				const { svg, bindFunctions } = await mermaid.render(mermaidId, sanitisedCode);
				containerElement.innerHTML = svg;
				const svgElement = document.getElementById(mermaidId);
				if (svgElement) {
					svgElement.classList.add('mx-auto', 'h-full');
					bindFunctions?.(svgElement);
				}
			})
			.catch((error) => {
				const el = document.createElement('pre');
				el.textContent = `Mermaid parse error: ${error}`;
				el.className = 'md-mermaid-error';
				containerElement.appendChild(el);
			});

		return containerElement;
	}

	sanitiseCode(mermaidCode: string) {
		let sanitisedCode = mermaidCode.replace(/\n/g, '\n');
		sanitisedCode = sanitisedCode.replace(/&gt;/g, '>');
		sanitisedCode = sanitisedCode.replace(/&lt;/g, '<');

		return sanitisedCode;
	}
}

export const mermaidHelper = new MermaidHelper();
