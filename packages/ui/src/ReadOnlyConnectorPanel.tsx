import type { Boundary } from "@symphony/shared";
import { Button } from "./Button.js";
import { Card } from "./Card.js";

export interface ReadOnlyConnectorItem {
  kind: "email" | "slack" | "calendar" | "line_works";
  accessProfile: "read-only" | "draft-only";
  accountIds?: string[];
}

export interface ReadOnlyConnectorPanelProps {
  connectors: ReadOnlyConnectorItem[];
  selectedBoundary: Boundary;
  ingestingKind?: ReadOnlyConnectorItem["kind"] | null;
  onIngest?: (kind: ReadOnlyConnectorItem["kind"]) => void;
}

export function ReadOnlyConnectorPanel({
  connectors,
  selectedBoundary,
  ingestingKind,
  onIngest,
}: ReadOnlyConnectorPanelProps) {
  return (
    <Card className="p-4">
      <div className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[#374151]">
            Read-only Connectors
          </h2>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            {selectedBoundary} 境界に関連する connector から mock ingest を行います
          </p>
        </div>

        {connectors.length === 0 ? (
          <p className="text-sm text-[#9CA3AF]">利用可能な connector はありません</p>
        ) : (
          <div className="space-y-2">
            {connectors.map((connector) => (
              <div
                key={connector.kind}
                className="rounded-xl border border-[#E5E7EB] bg-[#FAFBFC] px-3 py-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#374151]">
                      {connector.kind}
                    </p>
                    <p className="mt-1 text-xs text-[#9CA3AF]">
                      access: {connector.accessProfile}
                    </p>
                    {connector.accountIds && connector.accountIds.length > 0 ? (
                      <p className="mt-1 text-xs text-[#9CA3AF]">
                        accounts: {connector.accountIds.join(", ")}
                      </p>
                    ) : null}
                  </div>
                  <Button
                    variant="outline"
                    className="!px-2 !py-1 !text-xs"
                    onClick={() => onIngest?.(connector.kind)}
                  >
                    {ingestingKind === connector.kind ? "Ingesting..." : "Ingest"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
