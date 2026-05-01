import type { AmbientTask, Run } from "@airlock/shared";

export type AmbientLink = {
  kind: "source" | "related" | "run" | "workspace" | "pr" | "obsidian";
  label: string;
  url: string;
};

export function buildAmbientLinks(args: {
  task?: AmbientTask;
  runs?: Run[];
}): AmbientLink[] {
  const links: AmbientLink[] = [];
  if (args.task) {
    addUrl(links, "source", "Source", args.task.original.rawPayloadRef);
    for (const [index, url] of args.task.enrichment.relatedLinks.entries()) {
      addUrl(links, inferKind(url), `Related ${index + 1}`, url);
    }
  }
  for (const run of args.runs ?? []) {
    addUrl(links, "run", `Run ${run.runId}`, run.executorRunHandle);
    if (run.branch) {
      links.push({
        kind: "workspace",
        label: `Branch ${run.branch}`,
        url: `airlock://run/${encodeURIComponent(run.runId)}/branch/${encodeURIComponent(run.branch)}`,
      });
    }
  }
  return dedupeLinks(links);
}

function addUrl(
  links: AmbientLink[],
  kind: AmbientLink["kind"],
  label: string,
  value?: string,
): void {
  if (!value || !isLinkLike(value)) return;
  links.push({ kind, label, url: value });
}

function inferKind(url: string): AmbientLink["kind"] {
  if (/github\.com\/.+\/pull\//i.test(url)) return "pr";
  if (/obsidian:\/\//i.test(url)) return "obsidian";
  return "related";
}

function isLinkLike(value: string): boolean {
  return /^(https?:\/\/|obsidian:\/\/|airlock:\/\/|ssh-pc:\/\/)/i.test(value);
}

function dedupeLinks(links: AmbientLink[]): AmbientLink[] {
  const seen = new Set<string>();
  return links.filter((link) => {
    const key = `${link.kind}:${link.url}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
