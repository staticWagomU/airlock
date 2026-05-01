# Step 9.1 exe.dev 操作面 spike

Date: 2026-05-01

## Sources

- exe.dev home: https://exe.dev/
- exe.dev proxy docs: https://exe.dev/docs/proxy
- exe.dev pricing: https://exe.dev/pricing
- exe.dev use-case intro: https://exe.dev/docs/use-case-intro
- exe.dev launch post: https://blog.exe.dev/meet-exe.dev
- exe.dev Shelley post: https://blog.exe.dev/shelley

## Findings

| Item | Finding |
| --- | --- |
| API | Public REST API is not documented in the checked official docs. The documented control surface is SSH. |
| CLI | The CLI-like interface is exposed through `ssh exe.dev ...`, not a separately installed local binary. |
| SSH | Supported and primary. Official docs show `ssh exe.dev`, `ssh exe.dev new`, `ssh exe.dev new --image=...`, `ssh <vm>.exe.xyz`, and `ssh exe.dev rm <vm-name>`. |
| Auth | Account/VM access is handled by exe.dev IAM and SSH auth. HTTP proxies start private to users with VM access. Non-authenticated smoke from this workspace failed with `Permission denied (publickey,keyboard-interactive)`, so no VM operation was performed. |
| HTTP proxy | VMs get `https://<vm>.exe.xyz/`. Proxy is private by default; public sharing is an explicit `ssh exe.dev share set-public <vmname>` operation. |
| Concurrency / quota | Pricing page lists a user pool with 50 VMs, 2 vCPUs, 8 GB memory, 25 GB disk, and 100 GB transfer for Individual. VMs share the user's resource pool. No machine-readable concurrency API was found. |
| Billing / usage | Fixed subscription plus additional disk / transfer and Shelley Tokens. Token pricing tracks model providers. No checked API for usage polling was found. |
| log tail | No exe.dev-specific log tail API was found. Treat as normal VM SSH: logs must be written by the launched process and tailed over SSH. |
| stop | No exe.dev-specific run stop API was found. Treat as normal VM SSH: stop Airlock-launched process by pid / process group. |
| resume | No exe.dev-specific resume API was found. Resume must be implemented at the agent command layer, same as `SshPcExecutor` (`codex exec --resume` or equivalent). |

## Decision

Adopt SSH as the Step 9.2 implementation route.

Priority result:

1. API: not selected because no public first-party API was found.
2. SSH: selected because it is the official documented operation surface and maps to the existing `SshPcExecutor` process model.
3. CLI: not selected as a separate local dependency because the documented commands are SSH subcommands.

## Policy

- `ExeDevExecutor` is Private-only for MVP.
- Work boundary must be rejected before dispatch because exe.dev VMs are external to the local control plane and Work credential / memory isolation is not yet proven.
- Public proxy sharing is out of scope. If an app preview is needed, keep the proxy private unless a human explicitly changes visibility.
- Usage and concurrency must be conservative config-backed limits until exe.dev exposes a machine-readable API.

## Implementation Notes for 9.2

- Reuse `SshCommandRunner` and the remote prompt/log/pid layout from `SshPcExecutor`.
- Add an `ExeDevExecutorConfig` with `vmName`, `sshHost`, `workspaceRoot`, `maxConcurrentRuns`, and optional `shellCommand`.
- Implement start/status/logs/resume/stop over SSH to `<vm>.exe.xyz`.
- Do not create/delete VMs automatically in MVP; require a pre-provisioned VM to avoid unexpected billing and lifecycle surprises.
