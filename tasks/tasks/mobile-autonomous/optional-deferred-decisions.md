# Mobile Autonomous Work Optional / Deferred Decisions

Date: 2026-05-01

## 11.1 LocalTmuxExecutor

Decision: defer implementation from the MVP.

Rationale:

- `plan.md` already states that `LocalTmuxExecutor` is not part of the MVP unless
  existing script migration demand appears.
- The current executor path has working adapter coverage for SSH PC, exe.dev,
  and Sprites. Adding tmux now would add local terminal coupling without closing
  a current Mobile Autonomous Work acceptance gap.
- A tmux adapter must not depend on parsing pane text as the source of truth.

Adapter design if revived:

- Treat tmux as a process supervisor, not the run state store.
- Persist run state in `RunStore`; persist progress in `ProgressEventStore` /
  `ProgressSink`.
- Launch a wrapper command that writes structured event JSON and raw logs to
  files under `.airlock/runs/<runId>/`.
- Use tmux pane state only as a liveness hint. Do not infer lifecycle state from
  arbitrary pane text.
- Implement `start/status/logs/resume/stop` through the existing `Executor`
  interface after a concrete migration need exists.

## 11.2 GitHub ProgressSink

Decision: keep Obsidian projection as the MVP progress surface; defer GitHub
writeback.

Rationale:

- The product source of truth forbids automatic Work communication sends.
- GitHub issue comments and PR comments are externally visible communication.
  They must not be automated for Work by default.
- Check runs are less conversational, but still create remote write side
  effects and require repository credential scoping that is not proven in this
  stream.
- The current Mobile UI and Obsidian Run note already expose run state,
  blockers, validation, artifacts, and harness audit fields.

If GitHub progress is added later:

- Prefer draft-only or human-approved updates for Work.
- Prefer a non-comment artifact such as a check run for machine status, but only
  after credential scope and repository write permissions are bounded.
- Keep `ProgressSink` fanout best-effort so GitHub projection failure never
  corrupts `RunStore`.
- Never post original Work communication history or raw connector content.

## 11.3 Executor Pool / Secret Injection Boundary

Decision: do not share Work and Private executor pools for remote executors in
the MVP.

Rationale:

- The product source of truth allows shared coding infrastructure only when
  context, memory, authentication, permissions, and logs remain separated.
- SSH PC, exe.dev, and Sprites can all execute arbitrary code. They must not
  receive connector tokens or raw communication history by default.
- exe.dev and Sprites remain Private-only until Work isolation is proven by
  tests and operational controls.

Policy:

- Work and Private may share implementation code, but not runtime credentials,
  memory stores, log namespaces, or remote workspace roots.
- Executor start environment must be allowlisted per executor.
- Connector tokens, OAuth refresh tokens, raw email/slack/calendar bodies, and
  full communication history are forbidden in remote executor environment
  injection.
- Work enablement for exe.dev / Sprites requires a separate review of credential
  scope, log retention, network policy, and repository permissions.
