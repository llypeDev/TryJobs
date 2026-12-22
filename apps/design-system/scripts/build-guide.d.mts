import type { Token } from "./build-tokens.mjs";

export declare function pageToMarkdown(source: string, tokens: Token[]): string;
export declare function componentsToMarkdown(): string;
export declare function buildGuide(tokens: Token[]): string;
