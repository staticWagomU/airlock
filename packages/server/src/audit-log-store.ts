import type { AuditLogEntry, Boundary } from "@symphony/shared";

export interface AuditLogStore {
  append(entry: AuditLogEntry): void;
  list(options?: {
    taskId?: string;
    boundary?: Boundary;
    limit?: number;
  }): AuditLogEntry[];
}

export class InMemoryAuditLogStore implements AuditLogStore {
  private entries: AuditLogEntry[] = [];
  private maxEntries = 1000;

  append(entry: AuditLogEntry): void {
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(-this.maxEntries);
    }
  }

  list(options?: {
    taskId?: string;
    boundary?: Boundary;
    limit?: number;
  }): AuditLogEntry[] {
    let result = this.entries;

    if (options?.taskId) {
      result = result.filter((e) => e.taskId === options.taskId);
    }
    if (options?.boundary) {
      result = result.filter((e) => e.boundary === options.boundary);
    }

    const limit = options?.limit ?? 50;
    return result.slice(-limit);
  }
}
