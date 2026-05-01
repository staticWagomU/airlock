// Types

export {
  CapabilityAwareConnectorSource,
  ConnectorOperationError,
  validateConnectorCapabilities,
} from "./capability-aware-connector-source.js";
// Composite
export { CompositeConnectorSource } from "./composite-connector-source.js";
// Auth
export type {
  ConnectorCredentialStore,
  ConnectorCredentials,
  GitHubCredentials,
  GoogleOAuth2Credentials,
  LineWorksCredentials,
  SlackCredentials,
} from "./connector-auth.js";
export {
  buildCredentialsFromEnv,
  EnvConnectorCredentialStore,
} from "./connector-auth.js";
export type { RetryOptions } from "./connector-retry.js";
// Retry
export { ConnectorFetchError, fetchWithRetry } from "./connector-retry.js";
export { FileReadOnlyConnectorSource } from "./file-read-only-source.js";
// GitHub
export {
  type BuildGitHubIssueIntakeOptions,
  buildGitHubIssueIntake,
  type GitHubIssueDispatchDefaults,
  type GitHubIssueIntakeResult,
} from "./github-issue-intake.js";
export {
  type GitHubIssueLabelMapping,
  type GitHubIssueRecord,
  type GitHubIssueRef,
  GitHubIssueSource,
  type ListReadyIssuesOptions,
  mapGitHubIssueLabels,
} from "./github-issue-source.js";
// Gmail
export { GmailConnectorSource } from "./gmail-connector-source.js";
// Google Auth
export {
  getGoogleAccessToken,
  refreshGoogleAccessToken,
} from "./google-auth.js";
// Google Calendar
export { GoogleCalendarConnectorSource } from "./google-calendar-connector-source.js";
// LINE WORKS
export { LineWorksConnectorSource } from "./line-works-connector-source.js";
// Implementations
export { MockReadOnlyConnectorSource } from "./mock-read-only-source.js";
// Registry & Connector types
export type {
  ConnectorAccessProfile,
  ConnectorCapability,
  ConnectorOperation,
  ConnectorRegistry,
  ReadOnlyConnector,
  ReadOnlyConnectorKind,
} from "./read-only-connector.js";
export {
  createReadOnlyConnector,
  DEFAULT_READ_ONLY_CONNECTOR_CAPABILITIES,
  MockConnectorRegistry,
  READ_ONLY_CONNECTOR_KINDS,
  supportsOperation,
} from "./read-only-connector.js";
// Slack
export { SlackConnectorSource } from "./slack-connector-source.js";
export type {
  ReadOnlyConnectorRecord,
  ReadOnlyConnectorSource,
} from "./types.js";
export {
  filterAndLimitRecords,
  inferBoundaryHintFromAccountId,
} from "./types.js";
