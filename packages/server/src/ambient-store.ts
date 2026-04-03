import type {
  AmbientTask,
  Boundary,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@symphony/shared";

export interface AmbientStore {
  listTasks(boundary?: Boundary): AmbientTask[];
  getTask(taskId: string): AmbientTask | undefined;
  saveTask(task: AmbientTask): void;
  listShortTermMemory(boundary?: Boundary): ShortTermMemoryEntry[];
  saveShortTermMemory(entry: ShortTermMemoryEntry): void;
  listLongTermMemory(boundary?: Boundary): LongTermMemoryEntry[];
  saveLongTermMemory(entry: LongTermMemoryEntry): void;
}

export class InMemoryAmbientStore implements AmbientStore {
  private readonly tasks = new Map<string, AmbientTask>();
  private readonly shortTermMemory = new Map<string, ShortTermMemoryEntry>();
  private readonly longTermMemory = new Map<string, LongTermMemoryEntry>();

  listTasks(boundary?: Boundary): AmbientTask[] {
    const tasks = Array.from(this.tasks.values());
    return boundary ? tasks.filter((task) => task.boundary === boundary) : tasks;
  }

  getTask(taskId: string): AmbientTask | undefined {
    return this.tasks.get(taskId);
  }

  saveTask(task: AmbientTask): void {
    this.tasks.set(task.id, task);
  }

  listShortTermMemory(boundary?: Boundary): ShortTermMemoryEntry[] {
    const now = Date.now();
    for (const [id, entry] of this.shortTermMemory) {
      if (new Date(entry.expiresAt).getTime() <= now) {
        this.shortTermMemory.delete(id);
      }
    }

    const entries = Array.from(this.shortTermMemory.values());
    return boundary
      ? entries.filter((entry) => entry.boundary === boundary)
      : entries;
  }

  saveShortTermMemory(entry: ShortTermMemoryEntry): void {
    this.shortTermMemory.set(entry.id, entry);
  }

  listLongTermMemory(boundary?: Boundary): LongTermMemoryEntry[] {
    const entries = Array.from(this.longTermMemory.values());
    return boundary
      ? entries.filter((entry) => entry.boundary === boundary)
      : entries;
  }

  saveLongTermMemory(entry: LongTermMemoryEntry): void {
    this.longTermMemory.set(entry.id, entry);
  }
}
