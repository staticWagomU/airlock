import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  loadWorkflow,
  renderPrompt,
  splitFrontMatter,
} from "../workflow-loader.js";

describe("splitFrontMatter", () => {
  it("should split content into frontmatter and body", () => {
    const content = "---\nkey: value\n---\nBody text here";
    const result = splitFrontMatter(content);
    expect(result.frontMatter).toBe("key: value");
    expect(result.body).toBe("Body text here");
  });

  it("should handle multi-line frontmatter", () => {
    const content = "---\nkey1: value1\nkey2: value2\n---\nBody";
    const result = splitFrontMatter(content);
    expect(result.frontMatter).toBe("key1: value1\nkey2: value2");
    expect(result.body).toBe("Body");
  });

  it("should handle empty body", () => {
    const content = "---\nkey: value\n---\n";
    const result = splitFrontMatter(content);
    expect(result.frontMatter).toBe("key: value");
    expect(result.body).toBe("");
  });

  it("should return null frontMatter for content without frontmatter delimiters", () => {
    const result = splitFrontMatter("No frontmatter here");
    expect(result.frontMatter).toBeNull();
    expect(result.body).toBe("No frontmatter here");
  });
});

describe("loadWorkflow", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "symphony-wf-test-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("should load and validate a WORKFLOW.md file", async () => {
    const workflowContent = [
      "---",
      "tracker:",
      "  kind: inbox",
      "  active_states: [unclaimed, running]",
      "  terminal_states: [done, cancelled]",
      "polling:",
      "  interval_ms: 3000",
      "workspace:",
      "  root: /tmp/workspaces",
      "hooks:",
      "  timeout_ms: 30000",
      "agent:",
      "  max_concurrent_agents: 5",
      "  max_retry_backoff_ms: 60000",
      "---",
      "You are a helpful coding assistant.",
      "Task: {{ task.description }}",
    ].join("\n");

    const filePath = join(tempDir, "WORKFLOW.md");
    await writeFile(filePath, workflowContent);

    const result = await loadWorkflow(filePath);
    expect(result.config.polling.interval_ms).toBe(3000);
    expect(result.config.agent.max_concurrent_agents).toBe(5);
    expect(result.promptTemplate).toContain("helpful coding assistant");
  });

  it("should use default values for missing config fields", async () => {
    const workflowContent = [
      "---",
      "tracker:",
      "  kind: inbox",
      "---",
      "Prompt template",
    ].join("\n");

    const filePath = join(tempDir, "WORKFLOW.md");
    await writeFile(filePath, workflowContent);

    const result = await loadWorkflow(filePath);
    expect(result.config.polling.interval_ms).toBe(5000);
    expect(result.config.agent.max_concurrent_agents).toBe(10);
    expect(result.config.workspace.root).toBe("~/symphony-workspaces/");
  });

  it("should reject invalid config", async () => {
    const workflowContent = [
      "---",
      "tracker:",
      "  kind: inbox",
      "polling:",
      "  interval_ms: -1",
      "---",
      "Prompt",
    ].join("\n");

    const filePath = join(tempDir, "WORKFLOW.md");
    await writeFile(filePath, workflowContent);

    await expect(loadWorkflow(filePath)).rejects.toThrow();
  });
});

describe("loadWorkflow edge cases", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "symphony-wf-edge-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("should throw when file does not exist", async () => {
    const filePath = join(tempDir, "nonexistent.md");
    await expect(loadWorkflow(filePath)).rejects.toThrow();
  });

  it("should return WorkflowDefinition with defaults when frontmatter is absent", async () => {
    const content = "Just a body with no frontmatter delimiters.";
    const filePath = join(tempDir, "no-frontmatter.md");
    await writeFile(filePath, content);

    const result = await loadWorkflow(filePath);
    expect(result.config.polling.interval_ms).toBe(5000);
    expect(result.config.agent.max_concurrent_agents).toBe(10);
    expect(result.promptTemplate).toBe(
      "Just a body with no frontmatter delimiters.",
    );
  });

  it("should throw on invalid YAML in frontmatter", async () => {
    const content = "---\ninvalid: [yaml: broken\n---\nBody";
    const filePath = join(tempDir, "bad-yaml.md");
    await writeFile(filePath, content);

    await expect(loadWorkflow(filePath)).rejects.toThrow();
  });

  it("should reject negative polling.interval_ms via zod validation", async () => {
    const content = [
      "---",
      "tracker:",
      "  kind: inbox",
      "polling:",
      "  interval_ms: -1",
      "---",
      "Prompt",
    ].join("\n");

    const filePath = join(tempDir, "negative-interval.md");
    await writeFile(filePath, content);

    await expect(loadWorkflow(filePath)).rejects.toThrow();
  });
});

describe("renderPrompt", () => {
  it("should render Liquid template with variables", async () => {
    const template = "Hello {{ name }}, you have {{ count }} tasks.";
    const result = await renderPrompt(template, {
      name: "Alice",
      count: 3,
    });
    expect(result).toBe("Hello Alice, you have 3 tasks.");
  });

  it("should handle missing variables gracefully", async () => {
    const template = "Hello {{ name }}!";
    const result = await renderPrompt(template, {});
    expect(result).toBe("Hello !");
  });

  it("should support Liquid filters", async () => {
    const template = "{{ name | upcase }}";
    const result = await renderPrompt(template, { name: "alice" });
    expect(result).toBe("ALICE");
  });

  it("should support conditionals", async () => {
    const template = "{% if urgent %}URGENT: {% endif %}{{ message }}";
    const result = await renderPrompt(template, {
      urgent: true,
      message: "Fix bug",
    });
    expect(result).toBe("URGENT: Fix bug");
  });

  it("should return empty string for empty template", async () => {
    const result = await renderPrompt("", {});
    expect(result).toBe("");
  });

  it("should throw on Liquid syntax errors", async () => {
    const template = "{% if %}broken{% endif %}";
    await expect(renderPrompt(template, {})).rejects.toThrow();
  });
});
