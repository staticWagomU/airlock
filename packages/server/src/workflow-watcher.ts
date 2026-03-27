import type { WorkflowDefinition } from "@symphony/shared";
import { watch, type FSWatcher } from "chokidar";
import { loadWorkflow } from "./workflow-loader.js";

export type WorkflowReloadCallback = (workflow: WorkflowDefinition) => void;
export type WorkflowErrorCallback = (error: Error) => void;

/**
 * Watches a WORKFLOW.md file for changes and triggers reload.
 * On successful reload, notifies via onReload callbacks.
 * On invalid file (bad YAML, schema violation), notifies via onError
 * callbacks and keeps the previous valid config (rollback strategy).
 */
export class WorkflowWatcher {
  private watcher: FSWatcher | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly debounceMs: number;
  private readonly filePath: string;
  private reloadCallbacks: WorkflowReloadCallback[] = [];
  private errorCallbacks: WorkflowErrorCallback[] = [];
  private currentWorkflow: WorkflowDefinition | null = null;

  constructor(filePath: string, options?: { debounceMs?: number }) {
    this.filePath = filePath;
    this.debounceMs = options?.debounceMs ?? 300;
  }

  /**
   * Register a callback for successful workflow reload.
   */
  onReload(callback: WorkflowReloadCallback): void {
    this.reloadCallbacks.push(callback);
  }

  /**
   * Register a callback for reload errors (invalid YAML, schema violation, etc.).
   */
  onError(callback: WorkflowErrorCallback): void {
    this.errorCallbacks.push(callback);
  }

  /**
   * Seed the initial workflow so that currentWorkflow is never null
   * after startup. This ensures a last-known-good config exists
   * even if the first file change is invalid.
   */
  setInitialWorkflow(workflow: WorkflowDefinition): void {
    this.currentWorkflow = workflow;
  }

  /**
   * Start watching the WORKFLOW.md file.
   */
  start(): void {
    this.watcher = watch(this.filePath, {
      persistent: true,
      ignoreInitial: true, // Don't trigger on initial scan (already loaded at startup)
    });
    this.watcher.on("change", () => this.scheduleReload());
  }

  /**
   * Stop watching the WORKFLOW.md file.
   */
  async stop(): Promise<void> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
    }
  }

  /**
   * Get the current workflow definition (last successfully loaded).
   */
  getCurrentWorkflow(): WorkflowDefinition | null {
    return this.currentWorkflow;
  }

  /**
   * Schedule a debounced reload of the workflow file.
   */
  private scheduleReload(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.reload().catch(() => {}); // Error handling via callbacks
    }, this.debounceMs);
  }

  /**
   * Reload the workflow file, validate, and notify callbacks.
   * On failure, keeps the previous valid config and notifies error callbacks.
   */
  private async reload(): Promise<void> {
    try {
      const workflow = await loadWorkflow(this.filePath);
      // Preflight validation passed (loadWorkflow validates via zod)
      this.currentWorkflow = workflow;
      for (const cb of this.reloadCallbacks) {
        cb(workflow);
      }
    } catch (error) {
      // Invalid WORKFLOW.md — notify error callbacks, keep previous config
      const err = error instanceof Error ? error : new Error(String(error));
      for (const cb of this.errorCallbacks) {
        cb(err);
      }
      // Do NOT update currentWorkflow — rollback strategy: keep the last valid config
    }
  }
}
