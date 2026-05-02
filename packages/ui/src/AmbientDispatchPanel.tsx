import type { AmbientTask, ExecutionTarget } from "@airlock/shared";
import { Button } from "./Button.js";
import { Card } from "./Card.js";

export interface AmbientDispatchPanelProps {
  tasks: AmbientTask[];
  selectedTaskId: string;
  repoPath: string;
  branch: string;
  title: string;
  description: string;
  successCriteria: string;
  relevantFacts: string;
  relatedLinks: string;
  executionTarget: ExecutionTarget;
  onSelectTask: (taskId: string) => void;
  onRepoPathChange: (value: string) => void;
  onBranchChange: (value: string) => void;
  onTitleChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onSuccessCriteriaChange: (value: string) => void;
  onRelevantFactsChange: (value: string) => void;
  onRelatedLinksChange: (value: string) => void;
  onExecutionTargetChange: (value: ExecutionTarget) => void;
  onDispatch: () => Promise<void> | void;
}

export function AmbientDispatchPanel({
  tasks,
  selectedTaskId,
  repoPath,
  branch,
  title,
  description,
  successCriteria,
  relevantFacts,
  relatedLinks,
  executionTarget,
  onSelectTask,
  onRepoPathChange,
  onBranchChange,
  onTitleChange,
  onDescriptionChange,
  onSuccessCriteriaChange,
  onRelevantFactsChange,
  onRelatedLinksChange,
  onExecutionTargetChange,
  onDispatch,
}: AmbientDispatchPanelProps) {
  const selectedTask =
    tasks.find((task) => task.id === selectedTaskId) ?? tasks[0] ?? null;
  const isDispatchable =
    selectedTask != null && selectedTask.boundary !== "ambiguous";
  const isReady = isDispatchable && repoPath.trim().length > 0;

  return (
    <Card className="p-4">
      <div className="space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[#374151]">実行設定</h2>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            Work / Private のタスクに repo path を指定して executor に渡します
          </p>
        </div>

        {tasks.length === 0 ? (
          <p className="text-sm text-[#9CA3AF]">
            dispatch 対象の ambient task はありません
          </p>
        ) : (
          <>
            <label className="block space-y-2">
              <span className="text-xs font-medium text-[#374151]">Task</span>
              <select
                value={selectedTask?.id ?? ""}
                onChange={(event) => onSelectTask(event.target.value)}
                className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#374151] outline-none focus:border-[#93B5E1]"
              >
                {tasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.original.title ?? task.original.text}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-2">
              <span className="text-xs font-medium text-[#374151]">
                Repo Path
              </span>
              <input
                type="text"
                value={repoPath}
                onChange={(event) => onRepoPathChange(event.target.value)}
                placeholder="/Users/you/dev/project"
                className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm text-[#374151] outline-none focus:border-[#93B5E1]"
              />
            </label>

            <label className="block space-y-2">
              <span className="text-xs font-medium text-[#374151]">Branch</span>
              <input
                type="text"
                value={branch}
                onChange={(event) => onBranchChange(event.target.value)}
                placeholder="feature/ambient-task"
                className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm text-[#374151] outline-none focus:border-[#93B5E1]"
              />
            </label>

            <label className="block space-y-2">
              <span className="text-xs font-medium text-[#374151]">Title</span>
              <input
                type="text"
                value={title}
                onChange={(event) => onTitleChange(event.target.value)}
                placeholder="Task packet title"
                className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm text-[#374151] outline-none focus:border-[#93B5E1]"
              />
            </label>

            <label className="block space-y-2">
              <span className="text-xs font-medium text-[#374151]">
                Description
              </span>
              <textarea
                value={description}
                onChange={(event) => onDescriptionChange(event.target.value)}
                placeholder="What should the executor do?"
                className="min-h-24 w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm text-[#374151] outline-none focus:border-[#93B5E1]"
              />
            </label>

            <label className="block space-y-2">
              <span className="text-xs font-medium text-[#374151]">
                Success Criteria
              </span>
              <textarea
                value={successCriteria}
                onChange={(event) =>
                  onSuccessCriteriaChange(event.target.value)
                }
                placeholder={"1 行 1 criteria\n例: 設定ファイルを特定する"}
                className="min-h-20 w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm text-[#374151] outline-none focus:border-[#93B5E1]"
              />
            </label>

            <label className="block space-y-2">
              <span className="text-xs font-medium text-[#374151]">
                Relevant Facts
              </span>
              <textarea
                value={relevantFacts}
                onChange={(event) => onRelevantFactsChange(event.target.value)}
                placeholder={"1 行 1 fact\n例: 今日中に返信が必要"}
                className="min-h-20 w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm text-[#374151] outline-none focus:border-[#93B5E1]"
              />
            </label>

            <label className="block space-y-2">
              <span className="text-xs font-medium text-[#374151]">
                Related Links
              </span>
              <textarea
                value={relatedLinks}
                onChange={(event) => onRelatedLinksChange(event.target.value)}
                placeholder={"1 行 1 URL\n例: https://example.com/task/1"}
                className="min-h-20 w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm text-[#374151] outline-none focus:border-[#93B5E1]"
              />
            </label>

            <div className="space-y-2">
              <span className="text-xs font-medium text-[#374151]">
                Execution Target
              </span>
              <div className="flex flex-wrap gap-2">
                {(["local", "remote"] as const).map((target) => (
                  <button
                    key={target}
                    type="button"
                    className={`rounded-full border px-3 py-1 text-xs transition-colors cursor-pointer ${
                      executionTarget === target
                        ? "border-[#93B5E1] bg-[#F0F6FF] text-[#374151]"
                        : "border-[#E5E7EB] bg-transparent text-[#9CA3AF] hover:bg-[#F0F6FF]"
                    }`}
                    onClick={() => onExecutionTargetChange(target)}
                  >
                    {target}
                  </button>
                ))}
              </div>
            </div>

            {selectedTask != null ? (
              <div className="rounded-xl bg-[#FAFBFC] p-3 text-xs text-[#9CA3AF]">
                <p>
                  boundary:{" "}
                  <span className="text-[#374151]">
                    {selectedTask.boundary}
                  </span>
                </p>
                <p className="mt-1">
                  summary:{" "}
                  <span className="text-[#374151]">
                    {selectedTask.enrichment.summary ??
                      selectedTask.original.text}
                  </span>
                </p>
                {!isDispatchable ? (
                  <p className="mt-2 text-[#DC2626]">
                    先にReviewでWorkまたはPrivateへ割り当ててください
                  </p>
                ) : null}
                {isDispatchable && repoPath.trim().length === 0 ? (
                  <p className="mt-2 text-[#9A5C00]">
                    実行するリポジトリの絶対パスが必要です
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="flex justify-end">
              <Button
                variant="cta"
                onClick={() => void onDispatch()}
                disabled={!isReady}
              >
                実行キューに送る
              </Button>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
