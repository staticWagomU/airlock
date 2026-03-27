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

  it("should throw for content without frontmatter", () => {
    expect(() => splitFrontMatter("No frontmatter here")).toThrow(
      "Invalid frontmatter format",
    );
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
});
