import {
  deriveAmbientTaskDispatchPreference,
  type AmbientTask,
  type Boundary,
} from "@symphony/shared";

export interface AmbientCrew {
  readonly boundary: Boundary;
  prepareTask(task: AmbientTask): AmbientTask;
  approveTask(task: AmbientTask): AmbientTask;
  canDispatch(task: AmbientTask): boolean;
}

function buildDefaultNextActions(task: AmbientTask): string[] {
  if (task.enrichment.nextActions.length > 0) {
    return task.enrichment.nextActions;
  }

  const text = `${task.original.text} ${task.enrichment.summary ?? ""}`.toLowerCase();
  if (
    /code|coding|implement|fix|bug|refactor|test|debug|コード|実装|修正|検証/.test(
      text,
    )
  ) {
    return ["investigate scope", "implement changes", "verify result"];
  }
  if (/reply|draft|返信|下書き|summary|要約/.test(text)) {
    return ["collect context", "prepare draft", "review wording"];
  }
  return ["clarify task", "prepare next step"];
}

abstract class BaseCrew implements AmbientCrew {
  abstract readonly boundary: Boundary;

  prepareTask(task: AmbientTask): AmbientTask {
    const now = new Date().toISOString();
    const nextActions = buildDefaultNextActions(task);
    const preparedStateTask: AmbientTask = {
      ...task,
      state: {
        kind:
          task.state.approvalStatus === "needs_review" ? "awaiting_review" : "enriched",
        approvalStatus: task.state.approvalStatus,
      },
      enrichment: {
        ...task.enrichment,
        nextActions,
      },
    };
    const preferredExecution = deriveAmbientTaskDispatchPreference(preparedStateTask);

    return {
      ...preparedStateTask,
      enrichment: {
        ...preparedStateTask.enrichment,
        summary: task.enrichment.summary ?? task.original.text,
        nextActions,
        generatedAt: task.enrichment.generatedAt ?? now,
      },
      dispatch: {
        ...task.dispatch,
        preferredExecution,
      },
      audit: {
        ...task.audit,
        updatedAt: now,
      },
    };
  }

  approveTask(task: AmbientTask): AmbientTask {
    const prepared = this.prepareTask({
      ...task,
      boundary: this.boundary,
      state: {
        kind: "enriched",
        approvalStatus: "auto",
      },
    });
    return {
      ...prepared,
      state: {
        ...prepared.state,
        approvalStatus: "auto",
      },
    };
  }

  canDispatch(task: AmbientTask): boolean {
    return (
      task.boundary === this.boundary &&
      task.state.approvalStatus === "auto" &&
      task.state.kind !== "awaiting_review" &&
      task.state.kind !== "cancelled" &&
      task.state.kind !== "completed"
    );
  }
}

export class WorkCrew extends BaseCrew {
  readonly boundary = "work" as const;
}

export class PrivateCrew extends BaseCrew {
  readonly boundary = "private" as const;
}

export class AmbiguousDesk implements AmbientCrew {
  readonly boundary = "ambiguous" as const;

  prepareTask(task: AmbientTask): AmbientTask {
    return {
      ...task,
      boundary: "ambiguous",
      state: {
        kind: "awaiting_review",
        approvalStatus: "needs_review",
      },
      dispatch: {
        ...task.dispatch,
        preferredExecution: "none",
      },
      audit: {
        ...task.audit,
        updatedAt: new Date().toISOString(),
      },
    };
  }

  approveTask(task: AmbientTask): AmbientTask {
    return this.prepareTask(task);
  }

  canDispatch(_task: AmbientTask): boolean {
    return false;
  }
}

export class AmbientCrewRegistry {
  private readonly workCrew = new WorkCrew();
  private readonly privateCrew = new PrivateCrew();
  private readonly ambiguousDesk = new AmbiguousDesk();

  forBoundary(boundary: Boundary): AmbientCrew {
    switch (boundary) {
      case "work":
        return this.workCrew;
      case "private":
        return this.privateCrew;
      case "ambiguous":
      default:
        return this.ambiguousDesk;
    }
  }
}
