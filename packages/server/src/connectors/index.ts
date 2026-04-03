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

// Auth
export type {
  GoogleOAuth2Credentials,
  SlackCredentials,
  LineWorksCredentials,
  ConnectorCredentials,
  ConnectorCredentialStore,
} from "./connector-auth.js";
export {
  EnvConnectorCredentialStore,
  buildCredentialsFromEnv,
} from "./connector-auth.js";

// Retry
export { fetchWithRetry, ConnectorFetchError } from "./connector-retry.js";
export type { RetryOptions } from "./connector-retry.js";

// Google Auth
export {
  refreshGoogleAccessToken,
  getGoogleAccessToken,
} from "./google-auth.js";

// Gmail
export { GmailConnectorSource } from "./gmail-connector-source.js";

// Slack
export { SlackConnectorSource } from "./slack-connector-source.js";

// Google Calendar
export { GoogleCalendarConnectorSource } from "./google-calendar-connector-source.js";

// LINE WORKS
export { LineWorksConnectorSource } from "./line-works-connector-source.js";

// Composite
export { CompositeConnectorSource } from "./composite-connector-source.js";
