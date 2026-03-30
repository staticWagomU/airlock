import { z } from "zod";
import type { TaskMode } from "./task-state.js";
import { taskModeSchema } from "./task-state.js";

export interface InboxEntry {
  description: string;
  repo?: string;
  host?: string;
  mode?: TaskMode;
  raw: string;
}

export const inboxEntrySchema = z.object({
  description: z.string().min(1),
  repo: z.string().optional(),
  host: z.string().optional(),
  mode: taskModeSchema.optional(),
  raw: z.string(),
});

const REPO_TAG = /@repo:(\S+)/gi;
const HOST_TAG = /@on:(\S+)/gi;
const AI_TAG = /@ai\b/gi;
const HUMAN_TAG = /@human\b/gi;
const EMPTY_REPO_TAG = /@repo:(?=\s|$)/gi;
const EMPTY_HOST_TAG = /@on:(?=\s|$)/gi;

export function parseInboxLine(line: string): InboxEntry {
  const raw = line;

  // Collect all repo matches; last one wins
  const repoMatches = [...line.matchAll(REPO_TAG)];
  const lastRepo =
    repoMatches.length > 0 ? repoMatches[repoMatches.length - 1][1] : undefined;

  // Collect all host matches; last one wins
  const hostMatches = [...line.matchAll(HOST_TAG)];
  const lastHost =
    hostMatches.length > 0 ? hostMatches[hostMatches.length - 1][1] : undefined;

  let mode: TaskMode | undefined;
  if (AI_TAG.test(line)) {
    mode = "ai";
  } else if (HUMAN_TAG.test(line)) {
    mode = "human";
  }

  const description = line
    .replace(REPO_TAG, "")
    .replace(HOST_TAG, "")
    .replace(EMPTY_REPO_TAG, "")
    .replace(EMPTY_HOST_TAG, "")
    .replace(AI_TAG, "")
    .replace(HUMAN_TAG, "")
    .replace(/\s+/g, " ")
    .trim();

  return { description, repo: lastRepo, host: lastHost, mode, raw };
}
