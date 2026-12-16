export type WhiteboardTheme = 'light' | 'dark';

export interface MountWhiteboardOptions {
	container: HTMLElement;
	source: unknown;
	theme: WhiteboardTheme;
	onChange: () => void;
}

export interface WhiteboardEditorHandle {
	readonly provider: string;
	readonly version: number;
	getSource(): unknown;
	hasContent(): boolean;
	exportPreview(): Promise<Blob | null>;
	setTheme(theme: WhiteboardTheme): void;
	destroy(): void;
}

export interface WhiteboardAdapter {
	readonly id: string;
	readonly version: number;
	mount(options: MountWhiteboardOptions): Promise<WhiteboardEditorHandle>;
}
