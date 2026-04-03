import type { ConnectorKind } from "@symphony/shared";

export type ReadOnlyConnectorKind = Extract<
  ConnectorKind,
  "email" | "slack" | "calendar" | "line_works"
>;

export const READ_ONLY_CONNECTOR_KINDS = [
  "email",
  "slack",
  "calendar",
  "line_works",
] as const satisfies readonly ReadOnlyConnectorKind[];

export type ConnectorAccessProfile = "read-only" | "draft-only";
export type ConnectorOperation = "read" | "draft";

export interface ConnectorCapability {
  readonly kind: ReadOnlyConnectorKind;
  readonly accessProfile: ConnectorAccessProfile;
}

export interface ReadOnlyConnector extends ConnectorCapability {
  supports(operation: ConnectorOperation): boolean;
}

export interface ConnectorRegistry {
  list(): ReadOnlyConnector[];
  get(kind: ReadOnlyConnectorKind): ReadOnlyConnector | undefined;
  supports(kind: ReadOnlyConnectorKind, operation: ConnectorOperation): boolean;
}

export function supportsOperation(
  accessProfile: ConnectorAccessProfile,
  operation: ConnectorOperation,
): boolean {
  return accessProfile === "read-only"
    ? operation === "read"
    : operation === "draft";
}

export function createReadOnlyConnector(
  capability: ConnectorCapability,
): ReadOnlyConnector {
  return {
    ...capability,
    supports(operation) {
      return supportsOperation(capability.accessProfile, operation);
    },
  };
}

export const DEFAULT_READ_ONLY_CONNECTOR_CAPABILITIES = [
  { kind: "email", accessProfile: "read-only" },
  { kind: "slack", accessProfile: "draft-only" },
  { kind: "calendar", accessProfile: "read-only" },
  { kind: "line_works", accessProfile: "draft-only" },
] as const satisfies readonly ConnectorCapability[];

export class MockConnectorRegistry implements ConnectorRegistry {
  private readonly connectors = new Map<ReadOnlyConnectorKind, ReadOnlyConnector>();

  constructor(
    capabilities: readonly ConnectorCapability[] = DEFAULT_READ_ONLY_CONNECTOR_CAPABILITIES,
  ) {
    for (const capability of capabilities) {
      this.connectors.set(capability.kind, createReadOnlyConnector(capability));
    }
  }

  list(): ReadOnlyConnector[] {
    return [...this.connectors.values()];
  }

  get(kind: ReadOnlyConnectorKind): ReadOnlyConnector | undefined {
    return this.connectors.get(kind);
  }

  supports(kind: ReadOnlyConnectorKind, operation: ConnectorOperation): boolean {
    return this.get(kind)?.supports(operation) ?? false;
  }
}
