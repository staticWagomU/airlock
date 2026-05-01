# Step 10.1 Sprites.dev 操作面 spike

Date: 2026-05-01

## Sources

- Sprites overview: https://docs.sprites.dev/
- Sprites quickstart: https://docs.sprites.dev/quickstart/
- Sprites CLI commands: https://docs.sprites.dev/cli/commands/
- Sprites API reference: https://docs.sprites.dev/api/dev-latest/
- Sprites Sprite API: https://docs.sprites.dev/api/dev-latest/sprites/
- Sprites Exec API: https://docs.sprites.dev/api/dev-latest/exec/
- Sprites Checkpoints API: https://docs.sprites.dev/api/v001-rc30/checkpoints/
- Sprites JavaScript SDK: https://docs.sprites.dev/sdks/javascript/
- Sprites product / billing page: https://sprites.dev/

## Findings

| Item | Finding |
| --- | --- |
| Runtime | Sprites are persistent, hardware-isolated Linux environments with ext4 filesystem persistence and automatic idle / wake behavior. |
| API | Public REST and WebSocket API is documented. Base URL is `https://api.sprites.dev`, authenticated by Bearer token. |
| SDK | Official SDKs include Go, JavaScript, Python, and Elixir. The JavaScript SDK is `@fly/sprites`, has no external dependencies, and requires Node.js 24.0.0 or later. This workspace's bundled Node is v24.14.0, so the requirement is compatible. |
| CLI | The `sprite` CLI supports auth, create/list/destroy, exec/console, checkpoint/list/info/delete/restore, proxy/url, and authenticated `sprite api`. The CLI is not installed in this workspace (`sprite: command not found`), and installing it is not required for the MVP. |
| Exec | Exec is exposed as WebSocket `/v1/sprites/{name}/exec` for interactive or long-running sessions. Sessions persist across disconnections and can be listed/attached. A simpler non-TTY POST `/v1/sprites/{name}/exec` also exists. |
| Checkpoint | `POST /v1/sprites/{name}/checkpoint` creates a filesystem checkpoint and returns streaming NDJSON. |
| Restore | `POST /v1/sprites/{name}/checkpoints/{checkpoint_id}/restore` restores to a checkpoint and returns streaming NDJSON. |
| Capability metadata | Sprites are Linux-only. Official docs list Ubuntu 25.10 plus common languages/tools, including Node.js, Python, Go, Ruby, Rust, Elixir, Java, Bun, Deno, Git, OpenAI Codex, and Claude CLI. |
| Network policy | Outbound network policy is available via authenticated REST API and applies immediately. This can back future limited-network dispatch policy, but the MVP can stay config-backed. |
| HTTP access | Each Sprite has a URL. It is private by default; public mode is explicit and should remain out of Airlock automation for sensitive work. |
| Billing | Billing is granular usage-based: CPU time, memory time, hot storage, and storage. Product docs state up to 8 CPUs and 16 GB RAM for a run, 100 GB persistent storage, and resource billing by actual usage. |
| Concurrency / quota | No machine-readable concurrency, quota, or current usage endpoint was found in the checked official docs. Airlock must enforce a local configured `maxConcurrentRuns` and expose usage as config-backed until a first-party endpoint is adopted. |

## Decision

Adopt the JavaScript SDK / API route for Step 10.2.

Priority result:

1. SDK: selected for implementation because it wraps the WebSocket protocol, mirrors Node `child_process` semantics, supports streaming sessions, and matches the existing TypeScript server runtime.
2. REST/WebSocket API: keep as the underlying contract and test seam. Use an internal client interface so the executor is not tightly coupled to the SDK in unit tests.
3. CLI: not selected as the runtime dependency because it is not installed here and would add a separate local binary requirement.

## Policy

- `SpritesExecutor` is Private-only for MVP.
- Sprites accepts only Linux-complete tasks. Any task text, prompt, or metadata that requires macOS, iOS simulator, Xcode, AppleScript, local Keychain, or local desktop automation must be rejected before dispatch.
- Work boundary is rejected until Work credential, memory, and communication-history isolation are proven for external Linux sandboxes.
- Sprite URL public mode is not automated. Keep URL auth private unless a human explicitly changes it outside this executor.
- Sprite create/destroy is not automated in MVP. Use a pre-provisioned Sprite to avoid accidental billing and irreversible data deletion.
- Usage and concurrency are config-backed until a checked machine-readable endpoint exists.

## Implementation Notes for 10.2

- Add a `SpritesExecutor` that implements `Executor`.
- Add `SpritesExecutorConfig` with `spriteName`, `token`, optional `apiUrl`, `workspaceRoot`, `maxConcurrentRuns`, `codexCommand`, and optional `restoreCheckpointId`.
- Use a small `SpritesClientPort` interface for unit tests:
  - create checkpoint with streaming progress
  - restore checkpoint with streaming progress
  - spawn a command / create a session
  - list sessions
  - attach or kill a session
- Start flow:
  1. reject non-private boundary
  2. reject macOS-dependent prompts
  3. enforce `maxConcurrentRuns`
  4. optionally restore configured checkpoint
  5. create a checkpoint before risky execution
  6. launch `codex exec` in the Sprite workspace
  7. persist handle as `sprites://<spriteName>/<sessionId>`
- `status` should map active session state to `running` and inactive / exited state to terminal state.
- `logs` should read buffered output through attach/session APIs when possible. If the SDK cannot expose durable log slices, the executor should write process output to a file in the Sprite workspace and read that file by exec.
- `resume` should launch a follow-up command with `codex exec --resume` or equivalent, same as other executor adapters.
- `stop` should kill only the Airlock-owned session and must not destroy the Sprite.
