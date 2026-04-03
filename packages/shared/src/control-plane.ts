import { z } from "zod";

/**
 * Sync direction between server and client control planes.
 *
 * - server_to_client: Server is authoritative, client is read-only cache
 * - client_to_server: Client pushes data (e.g., inbox entries)
 * - bidirectional: Both can update (requires conflict resolution)
 */
export const syncDirectionSchema = z.enum([
  "server_to_client",
  "client_to_server",
  "bidirectional",
]);
export type SyncDirection = z.infer<typeof syncDirectionSchema>;

/**
 * Per-resource sync direction configuration.
 *
 * tasks: TaskMarkdown lifecycle is server-managed
 * ambientTasks: AmbientTask triage/dispatch is server-managed
 * sessions: Agent sessions are server-managed
 * inbox: Client can push new inbox entries to server
 */
export const controlPlaneResourceSyncSchema = z.object({
  tasks: syncDirectionSchema,
  ambientTasks: syncDirectionSchema,
  sessions: syncDirectionSchema,
  inbox: syncDirectionSchema,
});
export type ControlPlaneResourceSync = z.infer<typeof controlPlaneResourceSyncSchema>;

/**
 * Defines the sync contract between server and client control planes.
 *
 * Design decision: Server is the source of truth for task state,
 * ambient task classification, and session management.
 * Electron's LocalControlPlane acts as a cache / offline fallback.
 */
export const controlPlaneContractSchema = z.object({
  authoritative: z.enum(["server", "client"]),
  syncDirection: syncDirectionSchema,
  resources: controlPlaneResourceSyncSchema,
  offlineFallback: z.boolean(),
});
export type ControlPlaneContract = z.infer<typeof controlPlaneContractSchema>;

/**
 * Default contract: server is authoritative, client is cache.
 */
export const DEFAULT_CONTROL_PLANE_CONTRACT: ControlPlaneContract = {
  authoritative: "server",
  syncDirection: "server_to_client",
  resources: {
    tasks: "server_to_client",
    ambientTasks: "server_to_client",
    sessions: "server_to_client",
    inbox: "client_to_server",
  },
  offlineFallback: true,
};
