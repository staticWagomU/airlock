# Airlock Deployment Guide

Ubuntu Desktop (always-on) への Airlock サーバーデプロイ手順。

## Prerequisites

- Node.js >= 20
- pnpm >= 9
- Tailscale (installed and authenticated)

## 1. Build

```bash
cd /home/<user>/airlock-github
pnpm install
pnpm build
```

## 2. Configure

```bash
sudo mkdir -p /etc/airlock
sudo cp deploy/.env.example /etc/airlock/.env
sudo chmod 600 /etc/airlock/.env
sudo vim /etc/airlock/.env   # Fill in required values
```

Keep `AIRLOCK_HOST` unset or set to `127.0.0.1` for the default deployment.
This keeps the control plane off the LAN and lets Tailscale Serve or an
authenticated tunnel terminate remote access.

## 3. Install systemd service

```bash
# Edit deploy/airlock.service — replace all <user> placeholders
sudo cp deploy/airlock.service /etc/systemd/system/airlock.service
sudo systemctl daemon-reload
sudo systemctl enable airlock
```

## 4. Start

```bash
sudo systemctl start airlock
```

## 5. Mobile Access Policy

Recommended access paths:

- Same-machine access: `http://127.0.0.1:3000`
- Smartphone access: Tailscale / VPN to the always-on control-plane host
- Remote browser access: authenticated tunnel terminating to `127.0.0.1:3000`

Allowed but stricter:

- Trusted LAN binding with `AIRLOCK_HOST=0.0.0.0`, only behind a host firewall
  or VPN-only network.

Forbidden:

- Direct public internet exposure of the Airlock UI or API.
- Public tunnel without authentication.
- Passing Work / Private connector credentials to a public proxy or remote
  executor.

Tailscale HTTPS example:

```bash
# Port 3000 を Tailscale HTTPS で公開
sudo tailscale serve https / http://localhost:3000

# 確認
tailscale serve status
```

## Service management

```bash
# Start / Stop / Restart
sudo systemctl start airlock
sudo systemctl stop airlock
sudo systemctl restart airlock

# Status
sudo systemctl status airlock

# Enable at boot / Disable
sudo systemctl enable airlock
sudo systemctl disable airlock
```

## Logs

```bash
# Follow logs in real-time
journalctl -u airlock -f

# Last 100 lines
journalctl -u airlock -n 100

# Logs since last boot
journalctl -u airlock -b

# Logs from specific time
journalctl -u airlock --since "2025-01-01 00:00:00"
```

## Troubleshooting

- **Server won't start**: Check `journalctl -u airlock -n 50` for error messages.
- **Permission denied**: Verify `ReadWritePaths` in the service file includes all directories Airlock needs to write to.
- **Env vars not loaded**: Confirm `/etc/airlock/.env` exists and has correct permissions (`600`).
- **Port conflict**: Change `AIRLOCK_PORT` in `/etc/airlock/.env` and restart.
