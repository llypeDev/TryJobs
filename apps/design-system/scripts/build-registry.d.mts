export type RegistryItem = {
  name: string;
  type: string;
  title: string;
  description: string;
  /** The group of its page. Missing on parts only other components use. */
  categories?: string[];
  dependencies?: string[];
  registryDependencies?: string[];
  files?: { path: string; type: string; target: string; content: string }[];
  cssVars?: Record<"theme" | "light" | "dark", Record<string, string>>;
  css?: Record<string, unknown>;
  docs?: string;
};

export declare const NAMESPACE: string;
export declare const registryDir: string;
/** `left` lists the components that need TryJobs itself, with the import that keeps each one out. */
export declare function loadRegistry(): Promise<{ items: RegistryItem[]; left: { name: string; why: string }[] }>;
