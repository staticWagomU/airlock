import { Dashboard, Layout, TaskList, TriageView } from "@symphony/ui";
import "./app.css";
import { useSymphonyStore } from "./store.js";

export function App() {
  const currentView = useSymphonyStore((s) => s.currentView);
  const setView = useSymphonyStore((s) => s.setView);
  const snapshot = useSymphonyStore((s) => s.snapshot);
  const tasks = useSymphonyStore((s) => s.tasks);
  const triageQueue = useSymphonyStore((s) => s.triageQueue);
  const removeTriageItem = useSymphonyStore((s) => s.removeTriageItem);

  function handleApprove(taskId: string) {
    removeTriageItem(taskId);
  }

  function handleReject(taskId: string) {
    removeTriageItem(taskId);
  }

  function handleHold(_taskId: string) {
    // Hold keeps in queue but visually marks it
  }

  return (
    <Layout currentView={currentView} onNavigate={setView}>
      {currentView === "dashboard" && (
        <Dashboard snapshot={snapshot} tasks={tasks} />
      )}
      {currentView === "triage" && (
        <TriageView
          queue={triageQueue}
          onApprove={handleApprove}
          onReject={handleReject}
          onHold={handleHold}
        />
      )}
      {currentView === "tasks" && <TaskList tasks={tasks} />}
    </Layout>
  );
}
