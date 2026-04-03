import type { AmbientTask, Boundary } from "@symphony/shared";
import type { AmbientCrewRegistry } from "./ambient-crew.js";
import type { AmbientStore } from "./ambient-store.js";

function touchTask(task: AmbientTask, now: string): AmbientTask {
  return {
    ...task,
    audit: {
      ...task.audit,
      updatedAt: now,
    },
  };
}

export function approveAmbientTask(args: {
  store: AmbientStore;
  taskId: string;
  boundary?: Boundary;
  crews?: AmbientCrewRegistry;
  now?: string;
}): AmbientTask | null {
  const task = args.store.getTask(args.taskId);
  if (!task) return null;

  const now = args.now ?? new Date().toISOString();
  const nextBoundary =
    task.boundary === "ambiguous" ? args.boundary ?? task.boundary : task.boundary;

  if (task.boundary === "ambiguous" && nextBoundary === "ambiguous") {
    throw new Error("Approving ambiguous tasks requires a concrete boundary");
  }

  const crew = args.crews?.forBoundary(nextBoundary);
  const approvedBase: AmbientTask = crew
    ? crew.approveTask({
        ...task,
        boundary: nextBoundary,
      })
    : {
        ...task,
        boundary: nextBoundary,
        state: {
          kind:
            (task.dispatch.preferredExecution === "none"
              ? "enriched"
              : "dispatched") as AmbientTask["state"]["kind"],
          approvalStatus: "auto",
        },
      };

  const updated = touchTask(approvedBase, now);

  args.store.saveTask(updated);
  return updated;
}

export function rejectAmbientTask(args: {
  store: AmbientStore;
  taskId: string;
  now?: string;
}): AmbientTask | null {
  const task = args.store.getTask(args.taskId);
  if (!task) return null;

  const now = args.now ?? new Date().toISOString();
  const updated = touchTask(
    {
      ...task,
      state: {
        kind: "cancelled",
        approvalStatus: "forbidden",
      },
    },
    now,
  );
  args.store.saveTask(updated);
  return updated;
}

export function holdAmbientTask(args: {
  store: AmbientStore;
  taskId: string;
  now?: string;
}): AmbientTask | null {
  const task = args.store.getTask(args.taskId);
  if (!task) return null;

  const now = args.now ?? new Date().toISOString();
  const updated = touchTask(
    {
      ...task,
      state: {
        kind: "awaiting_review",
        approvalStatus: "needs_review",
      },
    },
    now,
  );
  args.store.saveTask(updated);
  return updated;
}
