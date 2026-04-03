import { join } from "node:path";
import type {
  AmbientTask,
  Boundary,
  LongTermMemoryEntry,
  PromotionCandidate,
  ShortTermMemoryEntry,
} from "@symphony/shared";
import type { AmbientStore } from "./ambient-store.js";
import {
  defaultAmbientStoreDir,
  SqliteAmbientStore,
} from "./sqlite-ambient-store.js";

const BOUNDARIES: Boundary[] = ["work", "private", "ambiguous"];

export class PartitionedAmbientStore implements AmbientStore {
  private readonly stores: Record<Boundary, SqliteAmbientStore>;

  constructor(storeDir: string) {
    this.stores = {
      work: new SqliteAmbientStore(join(storeDir, "work.sqlite")),
      private: new SqliteAmbientStore(join(storeDir, "private.sqlite")),
      ambiguous: new SqliteAmbientStore(join(storeDir, "ambiguous.sqlite")),
    };
  }

  listTasks(boundary?: Boundary): AmbientTask[] {
    if (boundary) return this.stores[boundary].listTasks(boundary);
    return BOUNDARIES.flatMap((scope) => this.stores[scope].listTasks(scope));
  }

  getTask(taskId: string): AmbientTask | undefined {
    for (const boundary of BOUNDARIES) {
      const task = this.stores[boundary].getTask(taskId);
      if (task) return task;
    }
    return undefined;
  }

  saveTask(task: AmbientTask): void {
    for (const boundary of BOUNDARIES) {
      if (boundary !== task.boundary) {
        this.stores[boundary].deleteTask(task.id);
      }
    }
    this.stores[task.boundary].saveTask(task);
  }

  listShortTermMemory(boundary?: Boundary): ShortTermMemoryEntry[] {
    if (boundary) {
      return this.stores[boundary].listShortTermMemory(boundary);
    }
    return BOUNDARIES.flatMap((scope) =>
      this.stores[scope].listShortTermMemory(scope),
    );
  }

  saveShortTermMemory(entry: ShortTermMemoryEntry): void {
    for (const boundary of BOUNDARIES) {
      if (boundary !== entry.boundary) {
        this.stores[boundary].deleteShortTermMemory(entry.id);
      }
    }
    this.stores[entry.boundary].saveShortTermMemory(entry);
  }

  listLongTermMemory(boundary?: Boundary): LongTermMemoryEntry[] {
    if (boundary) {
      return this.stores[boundary].listLongTermMemory(boundary);
    }
    return BOUNDARIES.flatMap((scope) =>
      this.stores[scope].listLongTermMemory(scope),
    );
  }

  saveLongTermMemory(entry: LongTermMemoryEntry): void {
    for (const boundary of BOUNDARIES) {
      if (boundary !== entry.boundary) {
        this.stores[boundary].deleteLongTermMemory(entry.id);
      }
    }
    this.stores[entry.boundary].saveLongTermMemory(entry);
  }

  listPromotionCandidates(boundary?: Boundary): PromotionCandidate[] {
    if (boundary) {
      return this.stores[boundary].listPromotionCandidates(boundary);
    }
    return BOUNDARIES.flatMap((scope) =>
      this.stores[scope].listPromotionCandidates(scope),
    );
  }

  savePromotionCandidate(candidate: PromotionCandidate): void {
    for (const boundary of BOUNDARIES) {
      if (boundary !== candidate.boundary) {
        this.stores[boundary].deletePromotionCandidate(candidate.id);
      }
    }
    this.stores[candidate.boundary].savePromotionCandidate(candidate);
  }

  close(): void {
    for (const boundary of BOUNDARIES) {
      this.stores[boundary].close();
    }
  }
}

export function defaultPartitionedAmbientStoreDir(tasksDir: string): string {
  return defaultAmbientStoreDir(tasksDir);
}
