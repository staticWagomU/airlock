# Mobile Autonomous Work Development Environment

Date: 2026-05-01

## Node Runtime

This workspace does not assume `pnpm` is available from the default shell
`PATH`.

Use the bundled Codex Node runtime explicitly:

```sh
export PATH="/Users/wagomu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH"
```

Verified runtime:

```sh
node --version
# v24.14.0
```

## Verification Commands

Run package tools directly from `node_modules/.bin`:

```sh
node_modules/.bin/tsc -p packages/shared/tsconfig.json --noEmit
node_modules/.bin/tsc -p packages/server/tsconfig.json --noEmit
node_modules/.bin/tsc -p packages/web-app/tsconfig.json --noEmit
node_modules/.bin/tsc -p packages/ui/tsconfig.json --noEmit

node_modules/.bin/vitest run --project shared --project server
node_modules/.bin/vitest run packages/server/src/__tests__/api.test.ts

node_modules/.bin/biome check --write <changed-files>
```

When a package consumes another workspace package through `@airlock/*`, build
the producer package first if stale declarations cause type errors. For example,
run `node_modules/.bin/tsc -p packages/ui/tsconfig.json` before checking
`packages/web-app` after UI export changes.

## Known Baseline

As of 2026-05-01, `node_modules/.bin/vitest run --project shared --project
server` has known failures unrelated to Mobile Autonomous Work:

- `ambient-memory-service.test.ts`: 6 failures
- `ambient-store.test.ts`: 2 failures

Use focused target tests plus relevant package type checks for regression
validation until the known failures are fixed.
