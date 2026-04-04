import { serverEventSchema } from "@symphony/shared";
import type { SymphonyStore } from "./store.js";

interface WsClient {
  connect: () => void;
  disconnect: () => void;
}

export function createWsClient(url: string, store: SymphonyStore): WsClient {
  let ws: WebSocket | null = null;
  let reconnectAttempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  function getBackoffMs(): number {
    const base = 1000;
    const ms = base * 2 ** reconnectAttempt;
    return Math.min(ms, 30_000);
  }

  function scheduleReconnect() {
    if (disposed) return;
    const delay = getBackoffMs();
    reconnectAttempt++;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  }

  function connect() {
    if (disposed) return;
    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      reconnectAttempt = 0;
      store.setWsConnected(true);
    };

    ws.onclose = () => {
      store.setWsConnected(false);
      scheduleReconnect();
    };

    ws.onerror = () => {
      ws?.close();
    };

    ws.onmessage = (event) => {
      try {
        const data: unknown = JSON.parse(String(event.data));
        const parsed = serverEventSchema.safeParse(data);
        if (!parsed.success) return;

        const serverEvent = parsed.data;

        switch (serverEvent.type) {
          case "task-status-update":
            // Update task state in store
            store.setTasks(
              store.tasks.map((t) =>
                t.id === serverEvent.taskId
                  ? { ...t, state: serverEvent.newState }
                  : t,
              ),
            );
            break;
          case "needs-decision":
            store.addTriageItem({
              entry: serverEvent.entry,
              suggestion: serverEvent.suggestion,
              confidence: serverEvent.confidence,
              reason: serverEvent.reason,
            });
            break;
          case "heartbeat-summary":
            store.setHeartbeat(serverEvent);
            break;
          case "agent-log-stream":
            store.addAgentLog({
              taskId: serverEvent.taskId,
              sessionId: serverEvent.sessionId,
              message: serverEvent.message,
              timestamp: serverEvent.timestamp,
            });
            break;
          case "escalation":
            store.addEscalation({
              taskId: serverEvent.taskId,
              reason: serverEvent.reason,
              severity: serverEvent.severity,
              timestamp: serverEvent.timestamp,
            });
            break;
          case "usage-summary":
            store.setUsageSummary(serverEvent.payload);
            break;
        }
      } catch {
        // Ignore malformed messages
      }
    };
  }

  function disconnect() {
    disposed = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (ws) {
      ws.onclose = null;
      ws.close();
      ws = null;
    }
    store.setWsConnected(false);
  }

  return { connect, disconnect };
}
