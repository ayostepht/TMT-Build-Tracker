export interface Token {
	text: string;
	line: number;
	endLine: number;
}
export interface IntendedEntry {
	pattern: string;
	side: 'here' | 'there' | 'both';
	reason: string;
	confirm: boolean;
}
export interface LineCounts {
	added: number;
	removed: number;
	approx: boolean;
}
export type FileClass = 'identical' | 'mechanical' | 'different' | 'only-here' | 'only-there';
export interface Classification {
	class: FileClass;
	binary?: true;
	raw?: LineCounts;
	norm?: LineCounts;
}
export interface FileReport extends Classification {
	path: string;
	area: string;
	intended: number | null;
}
export interface Counts {
	files: number;
	inBoth: number;
	identical: number;
	mechanical: number;
	different: number;
	onlyHere: number;
	onlyThere: number;
	intended: number;
	intendedDifferent: number;
	intendedOnlyHere: number;
	intendedOnlyThere: number;
	rawAdded: number;
	rawRemoved: number;
	normAdded: number;
	normRemoved: number;
	intendedRawLines: number;
	mechanicalRawLines: number;
}
export interface Summary {
	areas: Array<Counts & { area: string }>;
	byRoot: { src: Counts; e2e: Counts };
	total: Counts;
}
export interface Report extends Summary {
	files: FileReport[];
	intended: Array<IntendedEntry & { matchedFiles: number; pathsMatchingGlob: number }>;
}
export interface CliOptions {
	json: boolean;
	files: boolean;
	top: number;
	help?: boolean;
	other?: string;
	here?: string;
	out?: string;
	intended?: string;
}

export const COMPARED_ROOTS: string[];
export const AREAS: string[];
export const MAX_EDIT: number;
export function areaOf(path: string): string;
export function globToRegExp(glob: string): RegExp;
export function globMatch(glob: string, path: string): boolean;
export function myersMatches(a: number[], b: number[], maxEdit?: number): [number, number][] | null;
export function splitLines(text: string): string[];
export function diffLines(textA: string, textB: string, maxEdit?: number): LineCounts;
export function tokenize(src: string, firstLine?: number): Token[];
export function normalizeTokens(tokens: Token[]): Token[];
export function tokenizeFile(path: string, text: string, normalize: boolean): Token[];
export function isCodeFile(path: string): boolean;
export function equalNormalized(path: string, textA: string, textB: string): boolean;
export function diffNormalized(
	path: string,
	textA: string,
	textB: string,
	maxEdit?: number
): LineCounts;
export function isBinary(buf: Buffer): boolean;
export function classifyFile(path: string, a: Buffer | null, b: Buffer | null): Classification;
export function intendedIndex(entries: IntendedEntry[], path: string, cls: FileClass): number;
export function listFiles(root: string, subs?: string[]): Promise<string[]>;
export function validateIntended(raw: unknown): IntendedEntry[];
export function compareTrees(
	here: string,
	other: string,
	intended?: IntendedEntry[]
): Promise<Report>;
export function summarize(files: FileReport[]): Summary;
export function renderText(report: Report, opts?: { top?: number; listFiles?: boolean }): string;
export function parseArgs(argv: string[]): { options?: CliOptions; error?: string };
export function main(
	argv: string[],
	io?: { out: (s: string) => unknown; err: (s: string) => unknown }
): Promise<number>;
