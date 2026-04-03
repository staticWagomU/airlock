import type {
  Boundary,
  ConnectorCapabilityMode,
  ConnectorConfiguration,
} from "@symphony/shared";
import { isConnectorModePolicyAllowed } from "@symphony/shared";
import { Button } from "./Button.js";
import { Card } from "./Card.js";

export interface ConnectorConfigurationPanelProps {
  selectedBoundary: Boundary;
  configurations: ConnectorConfiguration[];
  onToggleEnabled?: (configuration: ConnectorConfiguration) => void;
  onToggleMode?: (
    configuration: ConnectorConfiguration,
    mode: ConnectorCapabilityMode,
  ) => void;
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
  onToggleEnabled,
  onToggleMode,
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

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    className="!px-2 !py-1 !text-xs"
                    onClick={() => onToggleEnabled?.(configuration)}
                  >
                    {configuration.enabled ? "Disable" : "Enable"}
                  </Button>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {(Object.keys(MODE_LABELS) as ConnectorCapabilityMode[]).map(
                    (mode) => {
                      const active = configuration.modes.includes(mode);
                      const allowed = isConnectorModePolicyAllowed(
                        configuration,
                        mode,
                      );
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() =>
                            allowed ? onToggleMode?.(configuration, mode) : undefined
                          }
                          disabled={!allowed}
                          className={`rounded-full px-2 py-0.5 text-xs transition-colors ${
                            active
                              ? "bg-[#F0F6FF] text-[#93B5E1]"
                              : allowed
                                ? "bg-[#F5F5F5] text-[#9CA3AF] cursor-pointer"
                                : "bg-[#F5F5F5] text-[#D1D5DB] cursor-not-allowed"
                          }`}
                        >
                          {MODE_LABELS[mode]}
                        </button>
                      );
                    },
                  )}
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
