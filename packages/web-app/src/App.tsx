import {
  Dashboard,
  Layout,
  MemoryViewer,
  SubAgentPanel,
  TaskList,
  TriageView,
} from "@symphony/ui";
import { useEffect } from "react";
import "./app.css";
import { apiClient } from "./api-client.js";
import { useSymphonyStore } from "./store.js";

export function App() {
  const currentView = useSymphonyStore((s) => s.currentView);
  const setView = useSymphonyStore((s) => s.setView);
  const snapshot = useSymphonyStore((s) => s.snapshot);
  const tasks = useSymphonyStore((s) => s.tasks);
  const triageQueue = useSymphonyStore((s) => s.triageQueue);
  const removeTriageItem = useSymphonyStore((s) => s.removeTriageItem);
  const subAgents = useSymphonyStore((s) => s.subAgents);
  const setSubAgents = useSymphonyStore((s) => s.setSubAgents);
  const memoryEntries = useSymphonyStore((s) => s.memoryEntries);
  const setMemoryEntries = useSymphonyStore((s) => s.setMemoryEntries);

  // Fetch sub-agents when navigating to the sub-agents view
  useEffect(() => {
    if (currentView === "sub-agents") {
      apiClient
        .fetchSubAgents()
        .then(setSubAgents)
        .catch(() => {});
    }
  }, [currentView, setSubAgents]);

  // Fetch memory entries when navigating to the memory view
  useEffect(() => {
    if (currentView === "memory") {
      apiClient
        .fetchMemoryEntries()
        .then(setMemoryEntries)
        .catch(() => {});
    }
  }, [currentView, setMemoryEntries]);

  function handleApprove(taskId: string) {
    removeTriageItem(taskId);
  }

  function handleReject(taskId: string) {
    removeTriageItem(taskId);
  }

  function handleHold(_taskId: string) {
    // Hold keeps in queue but visually marks it
  }

  function handleDeleteMemory(key: string) {
    apiClient
      .deleteMemoryEntry(key)
      .then(() => {
        setMemoryEntries(memoryEntries.filter((e) => e.key !== key));
      })
      .catch(() => {});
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
      {currentView === "sub-agents" && <SubAgentPanel subAgents={subAgents} />}
      {currentView === "memory" && (
        <MemoryViewer entries={memoryEntries} onDelete={handleDeleteMemory} />
      )}
    </Layout>
  );
}
