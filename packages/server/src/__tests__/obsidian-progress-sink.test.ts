import { access, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProgressEvent } from "@airlock/shared";
import { describe, expect, it } from "vitest";
import { ObsidianProgressSink } from "../obsidian/obsidian-progress-sink.js";

const base = {
  emittedAt: "2026-05-01T03:34:00.000Z",
  runId: "run_20260501_123400_meet-jerky",
  taskId: "task_20260501_001",
} as const;

describe("ObsidianProgressSink", () => {
  it("creates a run note skeleton from runStarted", async () => {
    const vaultPath = await createVault();
    const sink = new ObsidianProgressSink({
      resolveRunContext: () => ({
        executor: "ssh-pc:mac-mini",
        issue: 123,
        repo: "staticWagomU/meet-jerky",
        source: "github_issue",
        taskText: "会議検知の失敗ケースを調査して修正する。",
      }),
      vaultPath,
    });

    await sink.emit({
      ...base,
      branch: "agent/issue-123",
      executorKind: "ssh-pc",
      type: "runStarted",
    });

    const markdown = await readRunNote(vaultPath);
    expect(markdown).toContain("run_id: run_20260501_123400_meet-jerky");
    expect(markdown).toContain("task_id: task_20260501_001");
    expect(markdown).toContain("repo: staticWagomU/meet-jerky");
    expect(markdown).toContain("status: running");
    expect(markdown).toContain("executor: ssh-pc:mac-mini");
    expect(markdown).toContain("source: github_issue");
    expect(markdown).toContain("issue: 123");
    expect(markdown).toContain("branch: agent/issue-123");
    expect(markdown).toContain("started_at: 2026-05-01T03:34:00.000Z");
    expect(markdown).toContain(
      "# Task\n\n会議検知の失敗ケースを調査して修正する。",
    );
    for (const section of [
      "# Plan",
      "# Progress",
      "# Validation",
      "# Artifacts",
      "# Blockers",
    ]) {
      expect(markdown).toContain(section);
    }
  });

  it("renders harness review, smoke, and rollback notes", async () => {
    const vaultPath = await createVault();
    const sink = new ObsidianProgressSink({
      resolveRunContext: () => ({
        harness: true,
        harnessReasons: ["Harness tasks must not auto-merge"],
        reviewerRequirement: "needs_review_before_terminal",
        rollbackNote: "Restart Airlock with the previous commit",
        smokeTest: "Run server harness tests",
        taskText: "Improve Airlock executor policy",
      }),
      vaultPath,
    });

    await sink.emit({
      ...base,
      executorKind: "ssh-pc",
      type: "runStarted",
    });

    const markdown = await readRunNote(vaultPath);
    expect(markdown).toContain("harness: true");
    expect(markdown).toContain("# Harness");
    expect(markdown).toContain(
      "- reviewer_requirement: needs_review_before_terminal",
    );
    expect(markdown).toContain("- smoke_test: Run server harness tests");
    expect(markdown).toContain(
      "- rollback_note: Restart Airlock with the previous commit",
    );
    expect(markdown).toContain("- reason: Harness tasks must not auto-merge");
  });

  it("updates existing front matter idempotently without replacing Task", async () => {
    const vaultPath = await createVault();
    const sink = new ObsidianProgressSink({ vaultPath });
    await writeSeedNote(vaultPath);

    await sink.emit({
      ...base,
      branch: "agent/issue-123",
      emittedAt: "2026-05-01T03:48:00.000Z",
      executorKind: "ssh-pc",
      type: "runStarted",
    });

    const markdown = await readRunNote(vaultPath);
    expect(markdown).toContain("status: running");
    expect(markdown).toContain("updated_at: 2026-05-01T03:48:00.000Z");
    expect(markdown).toContain("# Task\n\nUSER EDITED ORIGINAL TASK");
  });

  it("replaces Plan with a checklist", async () => {
    const { sink, vaultPath } = await createStartedSink();

    await sink.emit({
      ...base,
      emittedAt: "2026-05-01T03:40:00.000Z",
      items: [
        { checked: true, text: "方針確認" },
        { checked: false, text: "実装" },
      ],
      type: "planUpdated",
    });
    await sink.emit({
      ...base,
      emittedAt: "2026-05-01T03:41:00.000Z",
      items: [{ checked: true, text: "実装" }],
      type: "planUpdated",
    });

    const markdown = await readRunNote(vaultPath);
    expect(markdown).not.toContain("方針確認");
    expect(section(markdown, "Plan")).toBe("- [x] 実装");
    expect(markdown).toContain("# Task\n\nOriginal task text");
  });

  it("appends Progress entries without editing existing entries", async () => {
    const { sink, vaultPath } = await createStartedSink();

    await sink.emit(
      progressAppended("2026-05-01T03:40:00.000Z", "AGENTS.md を確認。"),
    );
    await sink.emit(
      progressAppended("2026-05-01T03:48:00.000Z", "原因候補を発見。"),
    );

    expect(section(await readRunNote(vaultPath), "Progress")).toBe(
      "## 12:40\nAGENTS.md を確認。\n\n## 12:48\n原因候補を発見。",
    );
  });

  it("replaces Validation with status checklists", async () => {
    const { sink, vaultPath } = await createStartedSink();

    await sink.emit({
      ...base,
      emittedAt: "2026-05-01T03:50:00.000Z",
      items: [
        { name: "targeted test", status: "passed" },
        { name: "build", status: "failed" },
        { name: "smoke", status: "pending" },
      ],
      type: "validationUpdated",
    });

    expect(section(await readRunNote(vaultPath), "Validation")).toBe(
      [
        "- [x] targeted test (passed)",
        `- [${" "}] build (failed)`,
        `- [${" "}] smoke (pending)`,
      ].join("\n"),
    );
  });

  it("appends Artifacts with kind-specific labels", async () => {
    const { sink, vaultPath } = await createStartedSink();

    await sink.emit({
      ...base,
      emittedAt: "2026-05-01T03:55:00.000Z",
      kind: "pr",
      label: "fix",
      ref: "https://github.com/x/y/pull/1",
      type: "artifactAdded",
    });
    await sink.emit({
      ...base,
      emittedAt: "2026-05-01T03:56:00.000Z",
      kind: "workspace",
      ref: "/tmp/workspace",
      type: "artifactAdded",
    });

    expect(section(await readRunNote(vaultPath), "Artifacts")).toBe(
      "- PR: fix: https://github.com/x/y/pull/1\n\n- Workspace: /tmp/workspace",
    );
  });

  it("replaces Blockers and clears them with なし", async () => {
    const { sink, vaultPath } = await createStartedSink();

    await sink.emit({
      ...base,
      blockers: ["認証が必要", "再現環境がない"],
      emittedAt: "2026-05-01T04:00:00.000Z",
      type: "blockerSet",
    });
    expect(section(await readRunNote(vaultPath), "Blockers")).toBe(
      "- 認証が必要\n- 再現環境がない",
    );

    await sink.emit({
      ...base,
      blockers: [],
      emittedAt: "2026-05-01T04:01:00.000Z",
      type: "blockerSet",
    });
    expect(section(await readRunNote(vaultPath), "Blockers")).toBe("なし");
  });

  it("reflects runFinished in front matter and appends the reason", async () => {
    const { sink, vaultPath } = await createStartedSink();

    await sink.emit({
      ...base,
      emittedAt: "2026-05-01T04:10:00.000Z",
      finalState: "blocked",
      reason: "3 回連続で検証に失敗",
      type: "runFinished",
    });

    const markdown = await readRunNote(vaultPath);
    expect(markdown).toContain("status: blocked");
    expect(markdown).toContain("updated_at: 2026-05-01T04:10:00.000Z");
    expect(section(markdown, "Blockers")).toBe(
      "なし\n\n- 3 回連続で検証に失敗",
    );
    expect(markdown).toContain("# Task\n\nOriginal task text");
  });

  it("does not reset terminal or blocked status from content-only events", async () => {
    const { sink, vaultPath } = await createStartedSink();

    await sink.emit({
      ...base,
      blockers: ["人間の確認が必要"],
      emittedAt: "2026-05-01T04:00:00.000Z",
      type: "blockerSet",
    });
    await sink.emit(progressAppended("2026-05-01T04:01:00.000Z", "追記のみ"));
    expect(await readRunNote(vaultPath)).toContain("status: blocked");

    await sink.emit({
      ...base,
      emittedAt: "2026-05-01T04:10:00.000Z",
      finalState: "done",
      type: "runFinished",
    });
    await sink.emit({
      ...base,
      emittedAt: "2026-05-01T04:11:00.000Z",
      kind: "log",
      ref: "tail.log",
      type: "artifactAdded",
    });
    expect(await readRunNote(vaultPath)).toContain("status: done");
  });

  it("serializes writes for the same run", async () => {
    const { sink, vaultPath } = await createStartedSink();

    await Promise.all([
      sink.emit(progressAppended("2026-05-01T03:40:00.000Z", "first")),
      sink.emit(progressAppended("2026-05-01T03:41:00.000Z", "second")),
      sink.emit(progressAppended("2026-05-01T03:42:00.000Z", "third")),
    ]);

    const progress = section(await readRunNote(vaultPath), "Progress");
    expect(progress).toContain("first");
    expect(progress).toContain("second");
    expect(progress).toContain("third");
  });

  it("debounces same-run writes without dropping append events", async () => {
    const vaultPath = await createVault();
    const sink = new ObsidianProgressSink({
      debounceMs: 1,
      resolveRunContext: () => ({ taskText: "Original task text" }),
      vaultPath,
    });

    await Promise.all([
      sink.emit({ ...base, executorKind: "local-process", type: "runStarted" }),
      sink.emit(progressAppended("2026-05-01T03:40:00.000Z", "first")),
      sink.emit(progressAppended("2026-05-01T03:41:00.000Z", "second")),
    ]);

    const progress = section(await readRunNote(vaultPath), "Progress");
    expect(progress).toContain("first");
    expect(progress).toContain("second");
  });

  it("rebuilds a run projection from event history without duplicating appended sections", async () => {
    const vaultPath = await createVault();
    const sink = new ObsidianProgressSink({
      resolveRunContext: () => ({ taskText: "Original task text" }),
      vaultPath,
    });
    await writeSeedNote(vaultPath);

    const events: ProgressEvent[] = [
      { ...base, executorKind: "ssh-pc", type: "runStarted" },
      progressAppended("2026-05-01T03:40:00.000Z", "history entry"),
      {
        ...base,
        emittedAt: "2026-05-01T03:41:00.000Z",
        kind: "log",
        ref: "tail.log",
        type: "artifactAdded",
      },
    ];

    await sink.rebuildRun(events);
    await sink.rebuildRun(events);

    const markdown = await readRunNote(vaultPath);
    expect(markdown).toContain("# Task\n\nUSER EDITED ORIGINAL TASK");
    expect(section(markdown, "Progress")).toBe("## 12:40\nhistory entry");
    expect(section(markdown, "Artifacts")).toBe("- Log: tail.log");
  });

  it("keeps unsafe run ids inside the vault by sanitizing only the file name", async () => {
    const vaultPath = await createVault();
    const sink = new ObsidianProgressSink({ vaultPath });
    const unsafeRunId = "../outside";

    await sink.emit({
      ...base,
      executorKind: "local-process",
      runId: unsafeRunId,
      type: "runStarted",
    });

    const notePath = sink.notePathForRun(unsafeRunId);
    expect(notePath).toBe(join(vaultPath, "Agent/Runs/run_outside.md"));
    expect(await readFile(notePath, "utf8")).toContain("run_id: ../outside");
    await expect(access(join(vaultPath, "../outside.md"))).rejects.toThrow();
  });

  it("rejects absolute runsDir because it is not relative to the vault", async () => {
    const vaultPath = await createVault();

    expect(
      () => new ObsidianProgressSink({ runsDir: "/tmp/airlock", vaultPath }),
    ).toThrow("runsDir must be relative");
  });

  it("rejects relative runsDir traversal before writing", async () => {
    const vaultPath = await createVault();
    const sink = new ObsidianProgressSink({
      runsDir: "../outside",
      vaultPath,
    });

    await expect(
      sink.emit({ ...base, executorKind: "local-process", type: "runStarted" }),
    ).rejects.toThrow("escaped vaultPath");
  });
});

async function createVault(): Promise<string> {
  return mkdtemp(join(tmpdir(), "airlock-obsidian-"));
}

async function createStartedSink(): Promise<{
  sink: ObsidianProgressSink;
  vaultPath: string;
}> {
  const vaultPath = await createVault();
  const sink = new ObsidianProgressSink({
    resolveRunContext: () => ({ taskText: "Original task text" }),
    vaultPath,
  });
  await sink.emit({
    ...base,
    executorKind: "local-process",
    type: "runStarted",
  });
  return { sink, vaultPath };
}

function progressAppended(timestamp: string, text: string): ProgressEvent {
  return {
    ...base,
    emittedAt: timestamp,
    entry: { text, timestamp },
    type: "progressAppended",
  };
}

async function readRunNote(vaultPath: string): Promise<string> {
  return readFile(
    join(vaultPath, "Agent/Runs/run_20260501_123400_meet-jerky.md"),
    "utf8",
  );
}

async function writeSeedNote(vaultPath: string): Promise<void> {
  const notePath = join(
    vaultPath,
    "Agent/Runs/run_20260501_123400_meet-jerky.md",
  );
  await mkdir(join(vaultPath, "Agent/Runs"), { recursive: true });
  await writeFile(
    notePath,
    [
      "---",
      "run_id: run_20260501_123400_meet-jerky",
      "task_id: task_20260501_001",
      "status: running",
      "updated_at: 2026-05-01T03:34:00.000Z",
      "---",
      "",
      "# Task",
      "",
      "USER EDITED ORIGINAL TASK",
      "",
      "# Plan",
      "",
      "# Progress",
      "",
      "# Validation",
      "",
      "# Artifacts",
      "",
      "# Blockers",
      "",
      "なし",
      "",
    ].join("\n"),
  );
}

function section(markdown: string, name: string): string {
  const marker = `# ${name}`;
  const start = markdown.indexOf(marker);
  if (start === -1) throw new Error(`missing section ${name}`);
  const contentStart = markdown.indexOf("\n", start) + 1;
  const rest = markdown.slice(contentStart);
  const next = rest.search(/\n# [^\n]+/);
  return (next === -1 ? rest : rest.slice(0, next)).trim();
}
