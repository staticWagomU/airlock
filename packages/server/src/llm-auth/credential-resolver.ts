import { EnvCredentialResolver } from "./env-credential-resolver.js";
import type { LLMCredential, LLMCredentialStore } from "./types.js";

/**
 * Multi-layer credential resolver chain.
 * Iterates through resolvers in order and returns the first match.
 */
export class CredentialResolver implements LLMCredentialStore {
  private readonly resolvers: LLMCredentialStore[];

  constructor(resolvers: LLMCredentialStore[]) {
    this.resolvers = resolvers;
  }

  resolve(providerId: string): LLMCredential | undefined {
    for (const resolver of this.resolvers) {
      const cred = resolver.resolve(providerId);
      if (cred) return cred;
    }
    return undefined;
  }
}

/**
 * Build the default credential resolver chain.
 *
 * Currently contains only the env resolver.
 * Future layers (config file, auth profile, etc.) will be added here.
 */
export function buildDefaultCredentialResolver(
  env?: Record<string, string | undefined>,
): CredentialResolver {
  return new CredentialResolver([
    new EnvCredentialResolver(env),
    // Future: ConfigCredentialResolver, AuthProfileResolver
  ]);
}
