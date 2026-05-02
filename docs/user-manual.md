# Airlock User Manual

This manual explains how to run Airlock locally and use the control plane day to day.

## 1. Concepts

Airlock has three fixed boundaries:

- `work`: work context, work connectors, work memory, and work execution policy
- `private`: personal context, personal connectors, personal memory, and personal execution policy
- `ambiguous`: holding area for tasks that need human classification before execution

The main objects are:

- Task: a captured request from text, inbox, connector, or issue intake
- Run: one execution attempt for a task
- Executor: an execution backend such as local process, SSH PC, exe.dev, or Sprites
- Progress sink: projection of run progress into stores or notes
- Memory: short-term context and approved long-term facts
- Connector: read or draft source for email, Slack, calendar, or LINE WORKS

## 2. Starting Airlock

### Local server

```sh
mkdir -p .airlock/tasks .airlock/data
touch .airlock/inbox.txt

pnpm --filter @airlock/server start \
  -- --inbox .airlock/inbox.txt \
  --tasks-dir .airlock/tasks \
  --workflow WORKFLOW.md \
  --ambient-store .airlock/data/ambient.sqlite \
  --connector-config-store .airlock/data/connectors.sqlite \
  --host 127.0.0.1 \
  --port 3001 \
  --agent-runner mock
```

Use `--agent-runner mock` for a safe local smoke test. Use `codex-cli` when you want to reuse the local Codex CLI login in `~/.codex`; use `codex` only when you have configured an OpenAI-compatible API key. Port `3001` matches the Vite development proxy; packaged or deployed setups commonly use port `3000`.

### Web UI

```sh
pnpm --filter @airlock/web-app dev
```

Open the Vite URL shown in the terminal. If the web app is served by the Airlock server or Electron shell, it uses the same origin or the injected server URL.

### Electron app

```sh
pnpm --filter @airlock/electron-app build:all
pnpm --filter @airlock/electron-app start
```

For a distributable build:

```sh
pnpm --filter @airlock/electron-app pack
```

## 3. First Smoke Test

Check the server:

```sh
curl http://127.0.0.1:3001/api/v1/state
curl http://127.0.0.1:3001/api/v1/ambient/control-plane
```

Create a private task:

```sh
curl -X POST http://127.0.0.1:3001/api/v1/ambient/tasks/ingest \
  -H 'Content-Type: application/json' \
  -d '{
    "input": "Summarize the current project state",
    "boundary": "private",
    "kind": "coding"
  }'
```

Refresh the web UI and confirm the task appears under the selected boundary.

## 4. Daily Workflow

### Capture a task

Use the capture form in the web UI or call `/api/v1/ambient/tasks/ingest`.

Recommended task text:

```text
Repository: staticWagomU/example
Goal: fix the failing parser test and prepare a reviewable patch.
Constraints: do not merge, do not send external messages.
Validation: run the parser test and summarize the result.
```

Keep the original user request intact. Airlock stores AI enrichment separately.

### Review ambiguous tasks

Tasks without a clear boundary should stay in `ambiguous`.

In the UI:

1. Open the review or task list view.
2. Inspect the original text, enrichment, and evidence.
3. Assign `work` or `private`, or reject/hold if the task is not actionable.

Do not dispatch ambiguous tasks to executors.

### Dispatch a task

In the dispatch panel:

1. Select a task.
2. Confirm repository path, branch, title, and success criteria.
3. Choose execution target and executor.
4. Dispatch.

The server validates packet policy and runtime compatibility before queueing or dispatch.

### Monitor a run

Use the mobile/control view or run list to inspect:

- current run state
- executor kind
- blocker reason
- task links
- audit log entries
- progress and validation summaries

Available run actions:

- Stop: requests cancellation with a reason
- Resume: sends a human-provided resume prompt to a stalled or recoverable run
- Change executor: changes the target executor for a run where policy allows it
- Acknowledge blocker: records that a blocker has been seen

### Manage memory

Short-term memory captures recent context. Long-term memory requires promotion.

In the memory view:

1. Inspect short-term entries.
2. Review promotion candidates.
3. Approve stable facts that should become long-term memory.
4. Reject candidates that are noisy, private in the wrong boundary, or not reusable.

Promotion and rejection are recorded through the server API.

### Use connectors

Read-only connector ingest supports email, Slack, calendar, and LINE WORKS style records.

Use connector configuration to enable or disable connector modes per boundary. Work connectors and private connectors should use separate accounts and separate storage.

For file-backed connector testing, pass:

```sh
--read-only-connector-data .airlock/connectors
```

Expected file names are connector specific JSON files in that directory.

## 5. Configuration Reference

### Required

| Variable | Meaning |
|---|---|
| `AIRLOCK_INBOX_PATH` | Path to inbox text file |
| `AIRLOCK_TASKS_DIR` | Path to task markdown directory |

### Server

| Variable | Meaning | Default |
|---|---|---|
| `AIRLOCK_WORKFLOW_PATH` | Workflow prompt path | `./WORKFLOW.md` |
| `AIRLOCK_HOST` | Bind host | `127.0.0.1` |
| `AIRLOCK_PORT` | Bind port | `3000` |
| `AIRLOCK_AGENT_RUNNER` | `mock`, `claude-code`, `codex`, or `codex-cli` | `mock` |
| `AIRLOCK_AMBIENT_STORE_PATH` | SQLite ambient store path | derived from task directory |
| `AIRLOCK_CONNECTOR_CONFIG_STORE_PATH` | SQLite connector config path | derived from task directory |
| `AIRLOCK_READ_ONLY_CONNECTOR_DATA_DIR` | File connector data directory | mock source |

### Model and usage

| Variable | Meaning |
|---|---|
| `AIRLOCK_OPENAI_API_KEY` | Unified OpenAI fallback key |
| `AIRLOCK_CODEX_API_KEY` | Codex runner key |
| `AIRLOCK_CODEX_MODEL` | Codex model |
| `AIRLOCK_CODEX_BASE_URL` | OpenAI-compatible base URL for Codex |
| `AIRLOCK_CODEX_CLI_PATH` | Codex CLI path for `codex-cli` |
| `AIRLOCK_CODEX_CLI_ARGS` | Extra `codex exec --json` args for `codex-cli` |
| `AIRLOCK_TRIAGE_API_KEY` | Triage key |
| `AIRLOCK_TRIAGE_MODEL` | Triage model |
| `AIRLOCK_TRIAGE_BASE_URL` | Triage base URL |
| `AIRLOCK_ANTHROPIC_API_KEY` | Anthropic key |
| `AIRLOCK_CHATGPT_OAUTH_TOKEN` | ChatGPT usage token |
| `AIRLOCK_CHATGPT_ACCOUNT_ID` | ChatGPT account id |
| `AIRLOCK_USAGE_POLL_INTERVAL_MS` | Usage monitor interval |

### Execution profiles

`AIRLOCK_EXECUTION_PROFILES` accepts a JSON array of execution profiles. `AIRLOCK_DEFAULT_EXECUTION_PROFILE_ID` selects a fallback profile when a task does not specify one.

Example:

```sh
export AIRLOCK_EXECUTION_PROFILES='[
  {
    "profileId": "private-codex",
    "displayName": "Private Codex",
    "runnerAdapter": "codex-cli",
    "defaultModelRef": "openai/gpt-4o-mini",
    "sandboxPolicy": "standard",
    "approvalPolicy": "unsafe_only",
    "allowedTools": ["codex", "shell", "tests"],
    "maxNetworkPermission": "normal",
    "maxFilesystemPermission": "workspace_write",
    "maxGitPermission": "branch_write",
    "preferredTarget": "local"
  }
]'
export AIRLOCK_DEFAULT_EXECUTION_PROFILE_ID=private-codex
```

## 6. Safe Mobile Access

Recommended:

- keep Airlock bound to `127.0.0.1`
- use Tailscale, VPN, or an authenticated tunnel for phone access
- terminate remote access to `127.0.0.1:3000`

Avoid:

- direct public internet exposure
- unauthenticated public tunnels
- sharing Work or Private connector credentials with a public proxy

See [Deployment Guide](../deploy/README.md) for a systemd and Tailscale setup.

## 7. Troubleshooting

### Server says inbox or tasks directory is missing

Create both paths or pass explicit CLI options:

```sh
mkdir -p .airlock/tasks
touch .airlock/inbox.txt
```

### Port already in use

Use another port:

```sh
--port 3001
```

or:

```sh
export AIRLOCK_PORT=3001
```

### Web UI cannot reach the API

Check:

- server is running
- browser points to the same host and port
- Electron injected `serverUrl` if using the packaged app
- no firewall blocks local or VPN access

### `pnpm` is unavailable in Codex desktop shell

Use the bundled runtime:

```sh
export PATH="/Users/wagomu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH"
node_modules/.bin/vitest run --project server
```

### SQLite native binding errors

Reinstall dependencies with lifecycle scripts enabled for `better-sqlite3`, or rebuild the package for the current Node runtime.

### Agent runner does not execute real work

Confirm `AIRLOCK_AGENT_RUNNER` is not `mock`, then verify the matching credentials:

- `codex`: `AIRLOCK_CODEX_API_KEY` or `AIRLOCK_OPENAI_API_KEY`
- `codex-cli`: a working `codex` command on `PATH`, or `AIRLOCK_CODEX_CLI_PATH`
- `claude-code`: `AIRLOCK_CLAUDE_CLI_PATH` if the binary is not on `PATH`

## 8. Operator Checklist

- Server starts and `/api/v1/state` responds.
- Web UI can load the control-plane snapshot.
- Work / Private / Ambiguous boundary selection works.
- Ambiguous tasks are reviewed before dispatch.
- Connector modes are enabled only for the intended boundary.
- Runs can be stopped and resumed.
- Audit log entries are visible for task decisions and dispatch actions.
- Mobile access is through VPN or an authenticated tunnel.
