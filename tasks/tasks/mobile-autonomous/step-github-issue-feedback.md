# GitHub Issue Status Feedback Policy

Date: 2026-05-01
Status: Design decision

## Context

`ambient-agent-runtime-spec.md` treats work-side external communication send as a non-goal and requires communication connectors to stay read/draft oriented. GitHub Issue comments are external communication: posting a progress comment changes a shared work system and can notify other people.

Therefore GitHub feedback must not be modeled as an automatic `send` path for Work tasks.

## Decision

MVP GitHub Issue feedback is `draft + local links`, not automatic comments.

- Run progress is written to local progress sinks, primarily Obsidian Run notes and `ProgressEventStore`.
- GitHub Issue intake records `sourceId` / `htmlUrl` so local UI can link back to the Issue.
- The system may prepare a draft Issue comment that contains run note, PR, and workspace links.
- Posting the draft comment requires an explicit human action outside autonomous execution.
- `agent:high-risk` and `ambiguous` Issues never produce automatic outbound GitHub writes.

## Draft Comment Shape

Draft comments should be short and mechanical:

```md
Airlock prepared a run for this issue.

- Run: <local control plane or Obsidian run note link>
- PR: <pull request link if available>
- Status: <queued|running|completed|failed>
```

The draft must avoid including raw private logs, connector credentials, or unredacted communication history.

## Non-Goals For MVP

- Automatic Issue comments
- GitHub Check Run status publishing
- PR comments generated without human review
- Any feedback path that grants the remote executor a GitHub token

## Follow-Up Implementation Hooks

- Add a `GitHubIssueFeedbackDraft` model.
- Generate feedback drafts from run state transitions.
- Surface drafts in the local control plane for manual copy/send or future explicit approval flow.
- Treat GitHub write credentials as local control-plane only; never pass them to remote executors.
