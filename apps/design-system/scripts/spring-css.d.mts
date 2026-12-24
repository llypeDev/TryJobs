export type SpringPhysics = { stiffness: number; damping: number; mass?: number };
export declare function springToCss(physics: SpringPhysics): { duration: string; curve: string };
