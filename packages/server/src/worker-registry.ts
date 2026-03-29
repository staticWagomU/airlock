import type { WorkerInfo, WorkerRegistration } from "@symphony/shared";

export class WorkerRegistry {
  private readonly workers = new Map<string, WorkerInfo>();

  register(registration: WorkerRegistration): WorkerInfo {
    const workerId = crypto.randomUUID();
    const now = new Date().toISOString();
    const worker: WorkerInfo = {
      workerId,
      hostname: registration.hostname,
      capabilities: registration.capabilities,
      maxConcurrent: registration.maxConcurrent,
      registeredAt: now,
      lastHeartbeatAt: now,
      status: "active",
    };
    this.workers.set(workerId, worker);
    return worker;
  }

  deregister(workerId: string): void {
    this.workers.delete(workerId);
  }

  heartbeat(workerId: string): boolean {
    const worker = this.workers.get(workerId);
    if (!worker) return false;
    worker.lastHeartbeatAt = new Date().toISOString();
    if (worker.status === "disconnected") {
      worker.status = "active";
    }
    return true;
  }

  getWorker(workerId: string): WorkerInfo | null {
    return this.workers.get(workerId) ?? null;
  }

  getActiveWorkers(): WorkerInfo[] {
    return Array.from(this.workers.values()).filter(
      (w) => w.status === "active",
    );
  }

  getWorkersForHost(hostname: string): WorkerInfo[] {
    return Array.from(this.workers.values()).filter(
      (w) => w.hostname === hostname && w.status !== "disconnected",
    );
  }

  detectDisconnected(timeoutMs: number): WorkerInfo[] {
    const now = Date.now();
    const disconnected: WorkerInfo[] = [];
    for (const worker of this.workers.values()) {
      if (worker.status === "disconnected") continue;
      const lastHb = new Date(worker.lastHeartbeatAt).getTime();
      if (now - lastHb > timeoutMs) {
        worker.status = "disconnected";
        disconnected.push(worker);
      }
    }
    return disconnected;
  }
}
