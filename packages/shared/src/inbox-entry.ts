import { z } from "zod";

export interface InboxEntry {
  description: string;
  repo?: string;
  host?: string;
  mode?: "ai" | "human";
  raw: string;
}

export const inboxEntrySchema = z.object({
  description: z.string().min(1),
  repo: z.string().optional(),
  host: z.string().optional(),
  mode: z.enum(["ai", "human"]).optional(),
  raw: z.string(),
});

const REPO_TAG = /@repo:(\S+)/;
const HOST_TAG = /@on:(\S+)/;
const AI_TAG = /@ai\b/;
const HUMAN_TAG = /@human\b/;

export function parseInboxLine(line: string): InboxEntry {
  const raw = line;

  const repoMatch = line.match(REPO_TAG);
  const repo = repoMatch ? repoMatch[1] : undefined;

  const hostMatch = line.match(HOST_TAG);
  const host = hostMatch ? hostMatch[1] : undefined;

  let mode: "ai" | "human" | undefined;
  if (AI_TAG.test(line)) {
    mode = "ai";
  } else if (HUMAN_TAG.test(line)) {
    mode = "human";
  }

  const description = line
    .replace(REPO_TAG, "")
    .replace(HOST_TAG, "")
    .replace(AI_TAG, "")
    .replace(HUMAN_TAG, "")
    .replace(/\s+/g, " ")
    .trim();

  return { description, repo, host, mode, raw };
}
