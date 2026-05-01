# LLM Provider Abstraction Audit

Date: 2026-05-01

## Current State

| Area | State |
| --- | --- |
| Shared provider types | Implemented in `packages/shared/src/llm-provider.ts`. |
| Shared usage types | Implemented in `packages/shared/src/llm-usage.ts` and exported through ws events. |
| Credential resolution | Implemented in `packages/server/src/llm-auth/`. `AIRLOCK_OPENAI_API_KEY` is a unified fallback for Codex and Triage. |
| Codex runner | `CodexRunner` accepts an injected `OpenAIClient`. `agent-runner-factory.ts` selects `RealOpenAIClient` when credentials are available and falls back to `MockOpenAIClient`. |
| Triage | `OpenAITriageClient` is still configured from `AIRLOCK_TRIAGE_*` in `createTriageEngine`; it is not yet using the shared `CredentialResolver` directly. |
| Claude | `ClaudeCodeRunner` remains CLI-based. Anthropic OAuth credentials are used by usage monitoring, not by the runner. |
| Usage fetchers | `OpenAICodexUsageFetcher`, `AnthropicUsageFetcher`, and `UsageMonitor` are implemented. |
| Usage wiring | `index.ts` builds usage fetchers from `buildDefaultCredentialResolver()` and broadcasts `usage-summary` events over WebSocket when credentials are available. |
| UI | WebSocket schema and heartbeat summary carry usage-oriented data, but Mobile Autonomous Work does not have a dedicated usage monitor UI verification. |

## Findings

- The original plan's Step 1 to Step 3 are implemented.
- Step 4 is partially implemented: config loader, agent-runner factory, and server
  wiring exist, but Triage still has a separate config path and there is no
  provider registry object.
- `CodexRunner` is not hardcoded to `MockOpenAIClient`; the default constructor
  is mock, while production creation goes through `agent-runner-factory.ts` and
  `RealOpenAIClient`.
- Usage Monitor is implemented and server-side WebSocket broadcast is wired, but
  an end-to-end browser/UI verification is outside this Mobile Autonomous Work
  stream.

## Follow-Up Scope

Move remaining LLM provider work out of this task history:

- unify Triage client construction with `CredentialResolver`
- decide whether a first-class provider registry is still useful
- add UI coverage for `usage-summary`
- document operational credential setup for OpenAI Codex OAuth and Anthropic
  OAuth usage polling
