# Mobile Autonomous Work Cross-Cutting Safety Audit

Date: 2026-05-01

## Checklist Evidence

| Checklist | Evidence |
| --- | --- |
| Work / Private / Ambiguous storage / memory / credential / log namespace separation | Ambient tasks and connector configs are partitioned by boundary in Electron local stores. Server APIs filter tasks, runs, memory, executor packets/results, and audit logs by boundary. `RunStore`, `ProgressEventStore`, and `AuditLogStore` all carry boundary-scoped operations. |
| Ambiguous task is not dispatched | `ExecutorRegistry.resolve` rejects `ambiguous` boundaries. Ambient review keeps ambiguous tasks in review state until explicitly approved into Work or Private. |
| Original task text is not overwritten | `AmbientTask.original` and `AmbientTask.enrichment` are separate fields. Intake tests assert tag stripping does not replace original intent beyond control tags; dispatch prompts are rendered from task packet enrichment without mutating the task. |
| AI enrichment is separate from original text | `AmbientCrewRegistry` writes summaries / next actions / links into `enrichment`, not `original`. Web UI dispatch defaults read both but keep the fields separate. |
| Issue / Obsidian / Web UI strings are not directly used as shell / path / branch | SSH workspace paths are derived from validated `runId`; branch names are validated by `validateBranchName`; executor start request mapping takes repo / branch only from structured packet fields. Prompt content is not used to derive repo / branch. |
| Work external communication is read / draft centered, not send automation | `TaskPacket.permissions.externalComms` is `forbidden`. Connector ingestion is read-oriented; GitHub ProgressSink writeback is deferred because comments/PR comments would be Work communication side effects. |
| Remote executor receives no connector token / raw communication history | `ExecutorDispatchService` sanitizes remote executor environments for `ssh-pc`, `exe-dev`, and `sprites`, removing connector token / credential keys and `RAW_COMMUNICATION_HISTORY`. |
| Destructive operation goes to needs_review / blocked | Harness policy marks destructive / irreversible and self-modifying Airlock changes as needing review / additional confirmation. Three-strike recovery moves repeated failures to `blocked`. |
| Harness task does not auto-merge | `evaluateHarnessPolicy` and `applyHarnessDispatchPolicy` force harness tasks to `needs_review`, set `autoMergeAllowed: false`, and require review before terminal success. |
| Progress projection failure does not corrupt run state source of truth | `RunStore` is the run state source of truth. `ProgressFanout` supports best-effort projection, and tests verify a failed projection sink can be isolated from other sinks. |

## Verification References

- `packages/server/src/__tests__/executor-registry.test.ts`
- `packages/server/src/__tests__/executor-start-request-mapper.test.ts`
- `packages/server/src/__tests__/executor-dispatch-service.test.ts`
- `packages/server/src/__tests__/harness-policy.test.ts`
- `packages/server/src/__tests__/run-recovery-policy.test.ts`
- `packages/server/src/__tests__/ssh-remote-workspace-manager.test.ts`
- `packages/shared/src/__tests__/progress-fanout.test.ts`
- `packages/electron-app/src/__tests__/local-control-plane-store.test.ts`
- `packages/electron-app/src/__tests__/text-intake.test.ts`
- `packages/web-app/src/__tests__/store.test.ts`
