import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  ExecutorTool,
  ExternalCommsPermission,
  FilesystemPermission,
  GitPermission,
  NetworkPermission,
  TaskMarkdown,
  TaskPacketOutputs,
} from "@symphony/shared";
import { splitFrontMatter } from "./workflow-loader.js";

const PACKET_SOURCE_LINE_RE = /^\[packet:([^\]]+)\]/;
const FILESYSTEM_RE = /^- filesystem:\s*(read_only|workspace_write)$/m;
const NETWORK_RE = /^- network:\s*(none|limited|normal)$/m;
const GIT_RE = /^- git:\s*(read_only|branch_write)$/m;
const EXTERNAL_COMMS_RE = /^- external_comms:\s*(forbidden)$/m;
const REQUIRE_PATCH_RE = /^- require_patch:\s*(true|false)$/m;
const REQUIRE_SUMMARY_RE = /^- require_summary:\s*(true|false)$/m;
const REQUIRE_TEST_RESULTS_RE = /^- require_test_results:\s*(true|false)$/m;
const TOOL_BULLET_RE = /^- (claude_code|codex|shell|tests)$/gm;
const EXECUTION_PROFILE_REF_RE = /^- execution_profile_ref:\s*(\S+)$/m;
const CREDENTIAL_SCOPE_REF_RE = /^- credential_scope_ref:\s*(\S+)$/m;

export interface PacketTaskRuntimeHints {
  body: string;
  filesystem?: FilesystemPermission;
  network?: NetworkPermission;
  git?: GitPermission;
  externalComms?: ExternalCommsPermission;
  allowedTools?: ExecutorTool[];
  outputs?: TaskPacketOutputs;
  executionProfileRef?: string;
  credentialScopeRef?: string;
}

function parseBooleanMatch(match?: string): boolean | undefined {
  if (match === "true") return true;
  if (match === "false") return false;
  return undefined;
}

export function isPacketBackedTask(task: Pick<TaskMarkdown, "source_line">): boolean {
  return PACKET_SOURCE_LINE_RE.test(task.source_line);
}

export function parsePacketTaskRuntimeHints(
  body: string,
): PacketTaskRuntimeHints {
  const filesystem = body.match(FILESYSTEM_RE)?.[1] as
    | FilesystemPermission
    | undefined;
  const network = body.match(NETWORK_RE)?.[1] as NetworkPermission | undefined;
  const git = body.match(GIT_RE)?.[1] as GitPermission | undefined;
  const externalComms = body.match(EXTERNAL_COMMS_RE)?.[1] as
    | ExternalCommsPermission
    | undefined;
  const requirePatch = parseBooleanMatch(body.match(REQUIRE_PATCH_RE)?.[1]);
  const requireSummary = parseBooleanMatch(body.match(REQUIRE_SUMMARY_RE)?.[1]);
  const requireTestResults = parseBooleanMatch(
    body.match(REQUIRE_TEST_RESULTS_RE)?.[1],
  );
  const toolsSection = extractSection(body, "Allowed Tools");
  const allowedTools = Array.from(
    toolsSection.matchAll(TOOL_BULLET_RE),
    (match) => match[1] as ExecutorTool,
  );

  const executionProfileRef = body.match(EXECUTION_PROFILE_REF_RE)?.[1];
  const credentialScopeRef = body.match(CREDENTIAL_SCOPE_REF_RE)?.[1];

  const hasOutputs =
    requirePatch !== undefined ||
    requireSummary !== undefined ||
    requireTestResults !== undefined;

  return {
    body,
    filesystem,
    network,
    git,
    externalComms,
    allowedTools: allowedTools.length > 0 ? allowedTools : undefined,
    outputs: hasOutputs
      ? {
          requirePatch: requirePatch ?? false,
          requireSummary: requireSummary ?? true,
          requireTestResults: requireTestResults ?? false,
        }
      : undefined,
    executionProfileRef,
    credentialScopeRef,
  };
}

function extractSection(body: string, sectionTitle: string): string {
  const lines = body.split(/\r?\n/);
  const header = `## ${sectionTitle}`;
  const startIndex = lines.findIndex((line) => line.trim() === header);
  if (startIndex === -1) return "";

  const collected: string[] = [];
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.startsWith("## ")) break;
    collected.push(line);
  }
  return collected.join("\n");
}

export function buildPacketPolicySummary(hints: PacketTaskRuntimeHints): string {
  const lines = ["Execution Policy:"];
  if (hints.filesystem) lines.push(`- filesystem: ${hints.filesystem}`);
  if (hints.network) lines.push(`- network: ${hints.network}`);
  if (hints.git) lines.push(`- git: ${hints.git}`);
  if (hints.externalComms) lines.push(`- external_comms: ${hints.externalComms}`);
  if (hints.allowedTools && hints.allowedTools.length > 0) {
    lines.push(`- allowed_tools: ${hints.allowedTools.join(", ")}`);
  }
  if (hints.outputs) {
    lines.push(
      `- required_outputs: patch=${hints.outputs.requirePatch}, summary=${hints.outputs.requireSummary}, tests=${hints.outputs.requireTestResults}`,
    );
  }
  return lines.join("\n");
}

export async function readPacketTaskRuntimeHints(args: {
  tasksDir: string;
  task: TaskMarkdown;
}): Promise<PacketTaskRuntimeHints | null> {
  if (!isPacketBackedTask(args.task)) {
    return null;
  }

  const filePath = join(args.tasksDir, `task-${args.task.id}.md`);
  const content = await readFile(filePath, "utf-8");
  const { body } = splitFrontMatter(content);
  return parsePacketTaskRuntimeHints(body);
}
