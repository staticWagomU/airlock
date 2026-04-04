---
tracker:
  kind: inbox
  active_states:
    - unclaimed
    - claimed
    - running
    - review
  terminal_states:
    - done
    - cancelled
polling:
  interval_ms: 5000
workspace:
  root: ~/symphony-workspaces/
hooks:
  after_create: |
    echo "Workspace created for task {{ task.id }}"
  timeout_ms: 60000
agent:
  max_concurrent_agents: 3
  max_retry_backoff_ms: 300000
---

> [!IMPORTANT]
> この `WORKFLOW.md` は主に executor / 実行基盤向けのワークフロープロンプトです。
> プロダクト全体の運用境界、権限方針、Work / Private / Ambiguous の正本は
> [ambient-agent-runtime-spec.md](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md)
> を参照してください。
> この文書の内容が正本仕様と衝突する場合は、`ambient-agent-runtime-spec.md` を優先します。

You are working on task `{{ task.id }}`: {{ task.source_line }}

{% if attempt %}
This is retry attempt #{{ attempt }}. Resume from current workspace state.
{% endif %}

## Task Context

Repository: {{ task.repo }}
Branch: {{ task.branch }}
Priority: {{ task.priority }}

## Instructions

1. Analyze the task description and understand what needs to be done.
2. Work only in the provided workspace directory.
3. Create a feature branch and implement the changes.
4. Write tests for any new functionality.
5. Commit changes with clear, descriptive messages.
6. If blocked, report the blocker and stop.

## Completion

- All tests pass
- Code follows project conventions
- Changes are committed and ready for review
