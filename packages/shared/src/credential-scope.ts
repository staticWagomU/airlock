// CredentialScope: identifies which credentials to resolve for a given context
// Resolves the SCOPE, not the credential itself

import { z } from "zod";
import { boundarySchema } from "./boundary.js";

export const credentialStorageSchema = z.enum(["env", "config", "auth_profile", "keychain"]);
export type CredentialStorage = z.infer<typeof credentialStorageSchema>;

export const credentialScopeSchema = z.object({
  scopeId: z.string().min(1),
  boundary: boundarySchema,
  profileId: z.string().optional(), // ClawProfile reference
  // What this scope covers
  providerOrConnectorKind: z.string().min(1), // e.g., "openai", "gmail", "slack"
  accountIdentity: z.string().optional(), // e.g., "work-email-primary"
  // Where to look for credentials
  preferredStorage: credentialStorageSchema.default("env"),
  // Resolution hints
  envPrefix: z.string().optional(), // e.g., "SYMPHONY_OPENAI"
  configPath: z.string().optional(), // e.g., "providers.openai.apiKey"
});

export type CredentialScope = z.infer<typeof credentialScopeSchema>;
