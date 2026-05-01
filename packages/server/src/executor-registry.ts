import type {
  Boundary,
  ExecutableBoundary,
  Executor,
  ExecutorKind,
} from "@airlock/shared";

export type ExecutorRegistration = {
  executor: Executor;
  allowedBoundaries: ExecutableBoundary[];
  isAvailable?: () => boolean;
};

export type ExecutorResolveRequest = {
  kind: ExecutorKind;
  boundary: Boundary;
};

export type ExecutorResolveResult =
  | { ok: true; executor: Executor }
  | { ok: false; reason: string };

export class ExecutorRegistry {
  private readonly registrations = new Map<
    ExecutorKind,
    ExecutorRegistration
  >();

  register(registration: ExecutorRegistration): void {
    this.registrations.set(registration.executor.kind, {
      ...registration,
      allowedBoundaries: [...registration.allowedBoundaries],
    });
  }

  resolve(request: ExecutorResolveRequest): ExecutorResolveResult {
    if (request.boundary === "ambiguous") {
      return {
        ok: false,
        reason: "ambiguous boundary cannot be dispatched to an executor",
      };
    }

    const registration = this.registrations.get(request.kind);
    if (!registration) {
      return {
        ok: false,
        reason: `executor not registered: ${request.kind}`,
      };
    }

    if (!registration.allowedBoundaries.includes(request.boundary)) {
      return {
        ok: false,
        reason: `executor ${request.kind} is not allowed for ${request.boundary} boundary`,
      };
    }

    if (registration.isAvailable && !registration.isAvailable()) {
      return {
        ok: false,
        reason: `executor unavailable: ${request.kind}`,
      };
    }

    return { executor: registration.executor, ok: true };
  }
}
