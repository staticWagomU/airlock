import type { WorkflowConfig } from "@symphony/shared";

/**
 * Validate runtime configuration.
 * SPEC §8.1 step 2: skip dispatch if config is invalid.
 *
 * @param config - The workflow configuration to validate
 * @returns Object with valid flag and array of error messages
 */
export function validateConfig(config: WorkflowConfig): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  // Check tracker kind is set
  if (!config.tracker.kind) {
    errors.push("tracker.kind is not set");
  }

  // Check workspace root is set
  if (!config.workspace.root) {
    errors.push("workspace.root is not set");
  }

  // Check polling interval is positive
  if (config.polling.interval_ms <= 0) {
    errors.push(
      `polling.interval_ms must be positive, got ${config.polling.interval_ms}`,
    );
  }

  return { valid: errors.length === 0, errors };
}
