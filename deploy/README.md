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

## 5. Tailscale Serve (optional)

Tailscale の HTTPS で外部アクセスを有効にする場合:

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
