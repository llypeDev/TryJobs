export type Token = {
  name: string;
  category: string;
  group: string;
  description: string;
  light: string;
  dark: string;
  /** What a spring token was made from. */
  spring?: { stiffness: number; damping: number; mass?: number };
};

export declare const outputDir: string;
export declare function loadTokens(): Promise<Token[]>;
export declare function buildTokens(): Promise<Token[]>;
export declare function toCss(tokens: Token[]): string;
export declare function toScss(tokens: Token[]): string;
export declare function toTailwind(tokens: Token[]): string;
export declare function toMotion(): string;
