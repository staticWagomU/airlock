import type { AmbientStore } from "./ambient-store.js";
import { AmbientCrewRegistry } from "./ambient-crew.js";
import { saveTaskWithInitialMemory } from "./ambient-memory-service.js";
import {
  inferBoundaryHintFromAccountId,
  type ReadOnlyConnectorRecord,
} from "./connectors/mock-read-only-source.js";
import { AmbientRouter } from "./ambient-router.js";

export async function ingestConnectorRecords(args: {
  store: AmbientStore;
  records: ReadOnlyConnectorRecord[];
  boundaryHint?: "work" | "private" | "ambiguous";
  workspaceId?: string;
}): Promise<{ taskIds: string[] }> {
  const crews = new AmbientCrewRegistry();
  const router = new AmbientRouter();
  const taskIds: string[] = [];

  for (const record of args.records) {
    const { task } = router.ingestInboxEntry(
      {
        description: record.title ? `${record.title}: ${record.text}` : record.text,
        raw: record.text,
      },
      {
        connector: record.kind,
        accountId: record.accountId,
        workspaceId: args.workspaceId,
        boundaryHint:
          args.boundaryHint ?? inferBoundaryHintFromAccountId(record.accountId),
        sourceIdPrefix: record.sourceRef ?? `${record.kind}:${record.id}`,
        capturedAt: record.capturedAt,
      },
    );

    const prepared = crews.forBoundary(task.boundary).prepareTask({
      ...task,
      original: {
        ...task.original,
        rawPayloadRef: record.sourceRef ?? record.id,
      },
    });
    saveTaskWithInitialMemory(args.store, prepared);
    taskIds.push(prepared.id);
  }

  return { taskIds };
}
