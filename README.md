# Airlock

Airlock is a local control plane for ambient coding work. It keeps Work / Private / Ambiguous boundaries explicit, accepts tasks from inbox-style inputs, routes approved work to executors, and exposes a web UI for review, dispatch, memory, connector, and run operations.

## Quick Start

### 1. Install dependencies

Normal development environment:

```sh
pnpm install
```

Codex desktop fallback when `pnpm` is not on the default shell `PATH`:

```sh
export PATH="/Users/wagomu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH"
```

In that fallback mode, use `node_modules/.bin/*` directly for verification commands.

### 2. Prepare local state

```sh
mkdir -p .airlock/tasks .airlock/data
touch .airlock/inbox.txt
```

### 3. Build packages

```sh
pnpm -r run build
```

Fallback:

```sh
node_modules/.bin/tsc -p packages/shared/tsconfig.json
node_modules/.bin/tsc -p packages/ui/tsconfig.json
node_modules/.bin/tsc -p packages/server/tsconfig.json
node_modules/.bin/tsc -p packages/web-app/tsconfig.json
```

### 4. Start the server

```sh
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

After startup, the API is available at `http://127.0.0.1:3001/api/v1`.
The Vite web app proxies `/api` and `/ws` to `localhost:3001`.

### 5. Run the web UI

For development:

```sh
pnpm --filter @airlock/web-app dev
```

Open the Vite URL shown in the terminal. In production or packaged Electron usage, the web app reads the server URL from the Electron preload config or from the same origin. The deployment guide uses port `3000`; the Vite development proxy uses port `3001`.

## Common Commands

```sh
# Full package build
pnpm -r run build

# Full test suite
pnpm -r run test

# Lint
pnpm lint

# Targeted server tests
pnpm --filter @airlock/server test -- src/__tests__/api.test.ts

# Electron app after building renderer and main process
pnpm --filter @airlock/electron-app start

# Pack Electron app
pnpm --filter @airlock/electron-app pack
```

Fallback verification commands:

```sh
node_modules/.bin/vitest run --project shared --project server
node_modules/.bin/vitest run packages/server/src/__tests__/api.test.ts
node_modules/.bin/biome check <changed-files>
```

## Required Runtime Configuration

The server requires an inbox path and task directory. CLI arguments override environment variables.

| Setting | CLI | Environment | Required |
|---|---|---|---|
| Inbox file | `--inbox` | `AIRLOCK_INBOX_PATH` | yes |
| Task directory | `--tasks-dir` | `AIRLOCK_TASKS_DIR` | yes |
| Workflow file | `--workflow` | `AIRLOCK_WORKFLOW_PATH` | no, defaults to `./WORKFLOW.md` |
| Host | `--host` | `AIRLOCK_HOST` | no, defaults to `127.0.0.1` |
| Port | `--port` | `AIRLOCK_PORT` | no, defaults to `3000` |
| Agent runner | `--agent-runner` | `AIRLOCK_AGENT_RUNNER` | no, defaults to `mock` |
| Ambient store | `--ambient-store` | `AIRLOCK_AMBIENT_STORE_PATH` | no |
| Connector config store | `--connector-config-store` | `AIRLOCK_CONNECTOR_CONFIG_STORE_PATH` | no |
| Read-only connector data | `--read-only-connector-data` | `AIRLOCK_READ_ONLY_CONNECTOR_DATA_DIR` | no |

Supported agent runners:

- `mock`
- `claude-code`
- `codex`
- `codex-cli`

Use `codex-cli` when you want Airlock to run through the local Codex CLI and reuse the existing Codex login in `~/.codex`. Keep `codex` for the direct OpenAI-compatible API runner that needs an API key.

Optional model and usage environment variables:

| Variable | Purpose |
|---|---|
| `AIRLOCK_OPENAI_API_KEY` | Unified OpenAI key used as fallback for Codex and triage |
| `AIRLOCK_CODEX_API_KEY` | Codex runner API key |
| `AIRLOCK_CODEX_MODEL` | Codex runner model |
| `AIRLOCK_CODEX_BASE_URL` | Custom Codex/OpenAI-compatible base URL |
| `AIRLOCK_CODEX_CLI_PATH` | Path to Codex CLI for `codex-cli` runner |
| `AIRLOCK_CODEX_CLI_ARGS` | Extra `codex exec --json` args for `codex-cli` runner |
| `AIRLOCK_TRIAGE_API_KEY` | Triage OpenAI key |
| `AIRLOCK_TRIAGE_MODEL` | Triage model |
| `AIRLOCK_TRIAGE_BASE_URL` | Custom triage base URL |
| `AIRLOCK_ANTHROPIC_API_KEY` | Anthropic usage/provider credential |
| `AIRLOCK_CHATGPT_OAUTH_TOKEN` | ChatGPT subscription usage token |
| `AIRLOCK_CHATGPT_ACCOUNT_ID` | ChatGPT account id for usage calls |
| `AIRLOCK_USAGE_POLL_INTERVAL_MS` | Usage monitor polling interval |

## API Smoke Test

```sh
curl http://127.0.0.1:3001/api/v1/state
curl http://127.0.0.1:3001/api/v1/ambient/control-plane
```

Create a manual ambient task:

```sh
curl -X POST http://127.0.0.1:3001/api/v1/ambient/tasks/ingest \
  -H 'Content-Type: application/json' \
  -d '{
    "input": "Review the failing test and propose a small fix",
    "boundary": "private",
    "kind": "coding"
  }'
```

## Documentation

- [User Manual](docs/user-manual.md)
- [Deployment Guide](deploy/README.md)
- [Runtime Specification](ambient-agent-runtime-spec.md)
- [Workflow Prompt](WORKFLOW.md)
- [Development Environment Notes](tasks/tasks/mobile-autonomous/development-environment.md)

## Safety Defaults

- Keep the server bound to `127.0.0.1` unless it is behind a trusted VPN or authenticated tunnel.
- Do not expose the control plane directly to the public internet.
- Work / Private / Ambiguous boundaries are fixed product boundaries. Profiles, connectors, credentials, providers, tools, and executors live inside those boundaries.
- Work communication automation is read/draft oriented. Sending is not automated.
