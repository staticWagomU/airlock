import type {
  Boundary,
  ConnectorCapabilityMode,
  ConnectorConfiguration,
} from "@symphony/shared";
import { Card } from "./Card.js";

export interface ConnectorConfigurationPanelProps {
  selectedBoundary: Boundary;
  configurations: ConnectorConfiguration[];
}

const MODE_LABELS: Record<ConnectorCapabilityMode, string> = {
  read: "read",
  draft: "draft",
  write: "write",
  send: "send",
};

export function ConnectorConfigurationPanel({
  selectedBoundary,
  configurations,
}: ConnectorConfigurationPanelProps) {
  const filtered = configurations.filter(
    (configuration) => configuration.boundary === selectedBoundary,
  );

  return (
    <Card className="p-4">
      <div className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[#374151]">
            Connector Configuration
          </h2>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            {selectedBoundary} 境界で有効な connector と capability
          </p>
        </div>

        {filtered.length === 0 ? (
          <p className="text-sm text-[#9CA3AF]">設定された connector はありません</p>
        ) : (
          <div className="space-y-2">
            {filtered.map((configuration) => (
              <div
                key={configuration.id}
                className="rounded-xl border border-[#E5E7EB] bg-[#FAFBFC] px-3 py-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#374151]">
                      {configuration.label}
                    </p>
                    <p className="mt-1 text-xs text-[#9CA3AF]">
                      {configuration.connector} / {configuration.accountId}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      configuration.enabled
                        ? "bg-[#F0F6FF] text-[#374151]"
                        : "bg-[#F5F5F5] text-[#9CA3AF]"
                    }`}
                  >
                    {configuration.enabled ? "enabled" : "disabled"}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {configuration.modes.map((mode) => (
                    <span
                      key={mode}
                      className="rounded-full bg-[#F0F6FF] px-2 py-0.5 text-xs text-[#93B5E1]"
                    >
                      {MODE_LABELS[mode]}
                    </span>
                  ))}
                </div>

                {configuration.notes ? (
                  <p className="mt-3 text-xs text-[#9CA3AF]">
                    {configuration.notes}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

