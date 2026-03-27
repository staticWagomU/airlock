import { readFile } from "node:fs/promises";
import {
  type WorkflowConfig,
  type WorkflowDefinition,
  workflowConfigSchema,
} from "@symphony/shared";
import * as yaml from "js-yaml";
import { Liquid } from "liquidjs";

const liquid = new Liquid();

/**
 * Split content into YAML frontmatter and Markdown body.
 */
export function splitFrontMatter(content: string): {
  frontMatter: string | null;
  body: string;
} {
  const match = content.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return {
      frontMatter: null,
      body: content.trim(),
    };
  }
  return {
    frontMatter: match[1],
    body: match[2].trim(),
  };
}

/**
 * Load and validate a WORKFLOW.md file.
 */
export async function loadWorkflow(
  filePath: string,
): Promise<WorkflowDefinition> {
  const content = await readFile(filePath, "utf-8");
  const { frontMatter, body } = splitFrontMatter(content);

  let config: WorkflowConfig;
  if (frontMatter === null) {
    config = workflowConfigSchema.parse({ tracker: {} });
  } else {
    const rawConfig = yaml.load(frontMatter) as Record<string, unknown>;
    config = workflowConfigSchema.parse(rawConfig);
  }

  return {
    config,
    promptTemplate: body,
  };
}

/**
 * Render a Liquid template string with the given variables.
 */
export async function renderPrompt(
  template: string,
  variables: Record<string, unknown>,
): Promise<string> {
  return liquid.parseAndRender(template, variables);
}
