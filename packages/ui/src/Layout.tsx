import type { ReactNode } from "react";

export type ViewId =
  | "dashboard"
  | "triage"
  | "tasks"
  | "mobile"
  | "sub-agents"
  | "memory";

export interface LayoutProps {
  children: ReactNode;
  currentView: ViewId;
  onNavigate: (view: ViewId) => void;
}

interface NavItem {
  id: ViewId;
  label: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "triage", label: "Triage" },
  { id: "tasks", label: "Tasks" },
  { id: "mobile", label: "Mobile" },
  { id: "sub-agents", label: "SubAgents" },
  { id: "memory", label: "Memory" },
];

export function Layout({ children, currentView, onNavigate }: LayoutProps) {
  return (
    <div className="flex min-h-screen bg-white font-sans text-[#374151]">
      {/* Sidebar - desktop */}
      <aside className="hidden w-56 shrink-0 border-r border-[#E5E7EB] bg-[#F0F6FF] md:block">
        <div className="p-6">
          <h1 className="text-lg font-semibold text-[#374151]">Airlock</h1>
          <p className="mt-1 text-xs text-[#9CA3AF]">Ambient Orchestrator</p>
        </div>
        <nav className="mt-2 px-3">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`mb-1 flex w-full rounded-lg px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                currentView === item.id
                  ? "bg-white font-medium text-[#374151] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                  : "text-[#9CA3AF] hover:bg-white/50 hover:text-[#374151]"
              }`}
              onClick={() => onNavigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto">
        {/* Mobile header */}
        <header className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3 md:hidden">
          <h1 className="text-base font-semibold text-[#374151]">Airlock</h1>
        </header>

        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{children}</div>

        {/* Mobile bottom nav */}
        <nav className="fixed inset-x-0 bottom-0 flex border-t border-[#E5E7EB] bg-white md:hidden">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`flex flex-1 flex-col items-center py-3 text-xs transition-colors cursor-pointer ${
                currentView === item.id
                  ? "font-medium text-[#93B5E1]"
                  : "text-[#9CA3AF]"
              }`}
              onClick={() => onNavigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </main>
    </div>
  );
}
