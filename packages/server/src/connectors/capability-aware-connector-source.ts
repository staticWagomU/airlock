import type {
  ReadOnlyConnectorRecord,
  ReadOnlyConnectorSource,
} from "./mock-read-only-source.js";
import type {
  ConnectorAccessProfile,
  ConnectorCapability,
  ConnectorOperation,
  ConnectorRegistry,
  ReadOnlyConnectorKind,
} from "./read-only-connector.js";

/**
 * Typed error raised when a connector operation violates capability constraints.
 *
 * Exposes structured diagnostic fields (`kind`, `requestedOperation`,
 * `availableProfile`) so callers can decide how to handle the violation
 * without parsing the message string.
 */
export class ConnectorOperationError extends Error {
  readonly kind: ReadOnlyConnectorKind;
  readonly requestedOperation: ConnectorOperation;
  readonly availableProfile: ConnectorAccessProfile | undefined;

  constructor(
    kind: ReadOnlyConnectorKind,
    requestedOperation: ConnectorOperation,
    availableProfile: ConnectorAccessProfile | undefined,
  ) {
    const message =
      availableProfile === undefined
        ? `Connector kind "${kind}" is not registered — cannot perform "${requestedOperation}"`
        : `Connector kind "${kind}" has profile "${availableProfile}" — operation "${requestedOperation}" is not allowed`;
    super(message);
    this.name = "ConnectorOperationError";
    this.kind = kind;
    this.requestedOperation = requestedOperation;
    this.availableProfile = availableProfile;
  }
}

/**
 * Decorator that wraps a `ReadOnlyConnectorSource` and enforces capability
 * constraints **before** delegating to the inner source.
 *
 * This ensures that even if a caller bypasses the API layer, the connector
 * source itself will refuse operations that the registry does not permit.
 */
export class CapabilityAwareConnectorSource implements ReadOnlyConnectorSource {
  private readonly inner: ReadOnlyConnectorSource;
  private readonly registry: ConnectorRegistry;

  constructor(inner: ReadOnlyConnectorSource, registry: ConnectorRegistry) {
    this.inner = inner;
    this.registry = registry;
  }

  async list(
    kind: ReadOnlyConnectorKind,
    options?: { accountId?: string; limit?: number },
  ): Promise<ReadOnlyConnectorRecord[]> {
    const connector = this.registry.get(kind);

    if (!connector) {
      throw new ConnectorOperationError(kind, "read", undefined);
    }

    // The list() operation is always a "read" for read-only connectors
    // and "draft" for draft-only connectors. We derive the required
    // operation from the connector's access profile.
    const requiredOperation: ConnectorOperation =
      connector.accessProfile === "draft-only" ? "draft" : "read";

    if (!connector.supports(requiredOperation)) {
      throw new ConnectorOperationError(
        kind,
        requiredOperation,
        connector.accessProfile,
      );
    }

    return this.inner.list(kind, options);
  }
}

/**
 * Validates a list of connector capabilities for conflicts.
 *
 * Returns an array of human-readable error strings. An empty array means
 * all capabilities are valid.
 */
export function validateConnectorCapabilities(
  capabilities: readonly ConnectorCapability[],
): string[] {
  const seen = new Map<ReadOnlyConnectorKind, ConnectorAccessProfile>();
  const errors: string[] = [];

  for (const capability of capabilities) {
    const existing = seen.get(capability.kind);
    if (existing !== undefined && existing !== capability.accessProfile) {
      errors.push(
        `Connector kind "${capability.kind}" has conflicting access profiles: "${existing}" vs "${capability.accessProfile}"`,
      );
    } else {
      seen.set(capability.kind, capability.accessProfile);
    }
  }

  return errors;
}
