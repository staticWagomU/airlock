/**
 * agent-runner-factory.ts
 *
 * Responsibility: Create AgentRunner instances from configuration.
 * Extracted from createServer() (index.ts) to allow per-task runner
 * creation in the future (profile-aware dispatch).
 */

import type { AgentRunner, ExecutionProfile } from "@airlock/shared";
import { MockAgentRunner } from "./agent-runner-mock.js";
import { ClaudeCodeRunner } from "./claude-code-runner.js";
import { CodexCliRunner } from "./codex-cli-runner.js";
import type { OpenAIClient } from "./codex-runner.js";
import { CodexRunner, MockOpenAIClient } from "./codex-runner.js";
import type { CredentialResolver } from "./llm-auth/credential-resolver.js";
import { buildDefaultCredentialResolver } from "./llm-auth/index.js";
import { RealOpenAIClient } from "./openai-client.js";

export const AGENT_RUNNER_TYPES = [
  "mock",
  "claude-code",
  "codex",
  "codex-cli",
] as const;
export type AgentRunnerType = (typeof AGENT_RUNNER_TYPES)[number];

export interface AgentRunnerFactoryDeps {
  credentialResolver: CredentialResolver;
  config: AgentRunnerConfig;
}

/**
 * The subset of ServerConfig relevant to AgentRunner construction.
 */
export interface AgentRunnerConfig {
  agentRunner?: AgentRunnerType;
  claudeCode?: {
    cliPath?: string;
    env?: Record<string, string>;
  };
  codex?: {
    apiKey?: string;
    model?: string;
    baseUrl?: string;
  };
  codexCli?: {
    cliPath?: string;
    extraArgs?: string[];
    env?: Record<string, string>;
  };
}

/**
 * Create an AgentRunner for the given configuration with explicit dependencies.
 * This overload is for callers that already have a CredentialResolver.
 */
export function createAgentRunnerWithDeps(
  deps: AgentRunnerFactoryDeps,
): AgentRunner {
  return createAgentRunnerInternal(deps.config, deps.credentialResolver);
}

/**
 * Build the appropriate AgentRunner based on configuration.
 * Defaults to MockAgentRunner when no runner is specified.
 *
 * This is the drop-in replacement for the original createAgentRunner()
 * in index.ts. It builds its own CredentialResolver internally.
 */
export function createAgentRunner(config: AgentRunnerConfig): AgentRunner {
  const credentialResolver = buildDefaultCredentialResolver();
  return createAgentRunnerInternal(config, credentialResolver);
}

function createAgentRunnerInternal(
  config: AgentRunnerConfig,
  credentialResolver: CredentialResolver,
): AgentRunner {
  switch (config.agentRunner) {
    case "claude-code":
      return new ClaudeCodeRunner(config.claudeCode);
    case "codex-cli":
      return new CodexCliRunner(config.codexCli);
    case "codex": {
      // CredentialResolver で API Key を解決
      const cred = credentialResolver.resolve("openai");

      let client: OpenAIClient;
      if (cred?.apiKey) {
        client = new RealOpenAIClient({
          apiKey: cred.apiKey,
          baseUrl: config.codex?.baseUrl,
        });
      } else if (config.codex?.apiKey) {
        // 既存の config 経由のフォールバック
        client = new RealOpenAIClient({
          apiKey: config.codex.apiKey,
          baseUrl: config.codex?.baseUrl,
        });
      } else {
        // API Key なし → MockOpenAIClient（開発用）
        console.warn(
          "[airlock] No OpenAI API key found, using MockOpenAIClient",
        );
        client = new MockOpenAIClient();
      }
      return new CodexRunner(client, config.codex?.model);
    }
    default:
      return new MockAgentRunner();
  }
}

/**
 * Parse a ModelRef ("provider/model") to extract the model portion.
 * Returns undefined if the ref is not in "provider/model" format.
 */
function parseModelFromRef(modelRef: string): string | undefined {
  const idx = modelRef.indexOf("/");
  if (idx > 0 && idx < modelRef.length - 1) {
    return modelRef.slice(idx + 1);
  }
  return undefined;
}

/**
 * Create an AgentRunner from an ExecutionProfile.
 * Uses profile's runnerAdapter and defaultModelRef for runner configuration.
 * Falls back to config values when profile fields are not set.
 *
 * This enables per-task runner creation based on execution profiles,
 * while maintaining backward compatibility with global config.
 */
export function createAgentRunnerFromProfile(
  profile: ExecutionProfile,
  config: AgentRunnerConfig,
  credentialResolver?: CredentialResolver,
): AgentRunner {
  const resolver = credentialResolver ?? buildDefaultCredentialResolver();

  // Extract model from profile's ModelRef if available
  const profileModel = profile.defaultModelRef
    ? parseModelFromRef(profile.defaultModelRef)
    : undefined;

  // Build a synthetic config that overrides runner type and model from the profile
  const profileConfig: AgentRunnerConfig = {
    agentRunner: profile.runnerAdapter,
    claudeCode: config.claudeCode,
    codexCli: config.codexCli,
    codex: {
      ...config.codex,
      ...(profileModel ? { model: profileModel } : {}),
    },
  };

  return createAgentRunnerInternal(profileConfig, resolver);
}
