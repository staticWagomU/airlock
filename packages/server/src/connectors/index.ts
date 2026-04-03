// Types
export type { ReadOnlyConnectorSource, ReadOnlyConnectorRecord } from "./types.js";
export { filterAndLimitRecords, inferBoundaryHintFromAccountId } from "./types.js";

// Registry & Connector types
export type {
  ReadOnlyConnectorKind,
  ConnectorRegistry,
  ReadOnlyConnector,
  ConnectorCapability,
  ConnectorAccessProfile,
  ConnectorOperation,
} from "./read-only-connector.js";
export {
  MockConnectorRegistry,
  createReadOnlyConnector,
  supportsOperation,
  DEFAULT_READ_ONLY_CONNECTOR_CAPABILITIES,
  READ_ONLY_CONNECTOR_KINDS,
} from "./read-only-connector.js";

// Implementations
export { MockReadOnlyConnectorSource } from "./mock-read-only-source.js";
export { FileReadOnlyConnectorSource } from "./file-read-only-source.js";
export {
  CapabilityAwareConnectorSource,
  ConnectorOperationError,
  validateConnectorCapabilities,
} from "./capability-aware-connector-source.js";
