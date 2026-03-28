import { z } from "zod";

export const memoryEntrySchema = z.object({
  key: z.string().min(1),
  value: z.string().min(1),
  repo: z.string().optional(),
  tags: z.array(z.string()).optional(),
  createdAt: z.number().nonnegative(),
  updatedAt: z.number().nonnegative(),
});

export type MemoryEntry = z.infer<typeof memoryEntrySchema>;

export const memoryFilterSchema = z.object({
  repo: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

export type MemoryFilter = z.infer<typeof memoryFilterSchema>;

export interface MemoryStore {
  save(entry: MemoryEntry): void;
  get(key: string): MemoryEntry | undefined;
  delete(key: string): boolean;
  list(filter?: MemoryFilter): MemoryEntry[];
  toMarkdown(filter?: MemoryFilter): string;
}
