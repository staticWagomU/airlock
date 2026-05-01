import { z } from "zod";
import { boundarySchema } from "./boundary.js";

export const connectorKindSchema = z.enum([
  "email",
  "slack",
  "calendar",
  "line_works",
  "todo_text",
  "github",
  "manual",
  "system",
]);
export type ConnectorKind = z.infer<typeof connectorKindSchema>;

export const connectorCapabilityModeSchema = z.enum([
  "read",
  "draft",
  "write",
  "send",
]);
export type ConnectorCapabilityMode = z.infer<
  typeof connectorCapabilityModeSchema
>;

export const connectorCapabilitySchema = z.object({
  connector: connectorKindSchema,
  boundary: boundarySchema,
  modes: z.array(connectorCapabilityModeSchema).default([]),
});
export type ConnectorCapability = z.infer<typeof connectorCapabilitySchema>;

export const connectorIdentitySchema = z.object({
  connector: connectorKindSchema,
  accountId: z.string().min(1),
  label: z.string().min(1),
  boundary: boundarySchema,
});
export type ConnectorIdentity = z.infer<typeof connectorIdentitySchema>;

export const connectorConfigSourceSchema = z.enum([
  "default",
  "user",
  "imported",
]);
export type ConnectorConfigSource = z.infer<typeof connectorConfigSourceSchema>;

export const connectorConfigurationSchema = z.object({
  id: z.string().min(1),
  connector: connectorKindSchema,
  boundary: boundarySchema,
  accountId: z.string().min(1),
  label: z.string().min(1),
  enabled: z.boolean().default(true),
  modes: z.array(connectorCapabilityModeSchema).default([]),
  source: connectorConfigSourceSchema.default("default"),
  notes: z.string().optional(),
});
export type ConnectorConfiguration = z.infer<
  typeof connectorConfigurationSchema
>;

export function hasConnectorCapability(
  configuration: Pick<ConnectorConfiguration, "enabled" | "modes">,
  mode: ConnectorCapabilityMode,
): boolean {
  return configuration.enabled && configuration.modes.includes(mode);
}

export function isConnectorModePolicyAllowed(
  configuration: Pick<ConnectorConfiguration, "boundary" | "connector">,
  mode: ConnectorCapabilityMode,
): boolean {
  if (configuration.connector === "line_works" && mode === "send") {
    return false;
  }

  if (
    configuration.boundary === "work" &&
    (configuration.connector === "email" ||
      configuration.connector === "slack" ||
      configuration.connector === "line_works") &&
    mode === "send"
  ) {
    return false;
  }

  return true;
}

export function sanitizeConnectorModes(
  configuration: Pick<
    ConnectorConfiguration,
    "boundary" | "connector" | "modes"
  >,
): ConnectorCapabilityMode[] {
  return configuration.modes.filter((mode) =>
    isConnectorModePolicyAllowed(configuration, mode),
  );
}

export function sanitizeConnectorConfiguration(
  configuration: ConnectorConfiguration,
): ConnectorConfiguration {
  return {
    ...configuration,
    modes: sanitizeConnectorModes(configuration),
  };
}

export function buildDefaultConnectorConfigurations(): ConnectorConfiguration[] {
  const defaults: ConnectorConfiguration[] = [
    {
      id: "work-email-default",
      connector: "email",
      boundary: "work",
      accountId: "work-email-primary",
      label: "Work Email",
      enabled: true,
      modes: ["read", "draft"],
      source: "default",
      notes: "送信は人間レビュー必須",
    },
    {
      id: "work-slack-default",
      connector: "slack",
      boundary: "work",
      accountId: "work-slack-primary",
      label: "Work Slack",
      enabled: true,
      modes: ["read", "draft"],
      source: "default",
    },
    {
      id: "work-calendar-default",
      connector: "calendar",
      boundary: "work",
      accountId: "work-calendar-primary",
      label: "Work Calendar",
      enabled: true,
      modes: ["read"],
      source: "default",
    },
    {
      id: "work-line-works-default",
      connector: "line_works",
      boundary: "work",
      accountId: "work-line-works-primary",
      label: "Work LINE WORKS",
      enabled: true,
      modes: ["read", "draft"],
      source: "default",
      notes: "computer use は read-only / draft-only",
    },
    {
      id: "private-email-default",
      connector: "email",
      boundary: "private",
      accountId: "private-email-primary",
      label: "Private Email",
      enabled: true,
      modes: ["read", "draft"],
      source: "default",
    },
    {
      id: "private-slack-default",
      connector: "slack",
      boundary: "private",
      accountId: "private-slack-primary",
      label: "Private Slack",
      enabled: true,
      modes: ["read", "draft"],
      source: "default",
    },
    {
      id: "private-calendar-default",
      connector: "calendar",
      boundary: "private",
      accountId: "private-calendar-primary",
      label: "Private Calendar",
      enabled: true,
      modes: ["read", "write"],
      source: "default",
    },
  ];
  return defaults.map(sanitizeConnectorConfiguration);
}
