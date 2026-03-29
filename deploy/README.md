# Symphony Deployment Guide

Ubuntu Desktop (always-on) への Symphony サーバーデプロイ手順。

## Prerequisites

- Node.js >= 20
- pnpm >= 9
- Tailscale (installed and authenticated)

## 1. Build

```bash
cd /home/<user>/symphony-github
pnpm install
pnpm build
```

## 2. Configure

```bash
sudo mkdir -p /etc/symphony
sudo cp deploy/.env.example /etc/symphony/.env
sudo chmod 600 /etc/symphony/.env
sudo vim /etc/symphony/.env   # Fill in required values
```

## 3. Install systemd service

```bash
# Edit deploy/symphony.service — replace all <user> placeholders
sudo cp deploy/symphony.service /etc/systemd/system/symphony.service
sudo systemctl daemon-reload
sudo systemctl enable symphony
```

## 4. Start

```bash
sudo systemctl start symphony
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
sudo systemctl start symphony
sudo systemctl stop symphony
sudo systemctl restart symphony

# Status
sudo systemctl status symphony

# Enable at boot / Disable
sudo systemctl enable symphony
sudo systemctl disable symphony
```

## Logs

```bash
# Follow logs in real-time
journalctl -u symphony -f

# Last 100 lines
journalctl -u symphony -n 100

# Logs since last boot
journalctl -u symphony -b

# Logs from specific time
journalctl -u symphony --since "2025-01-01 00:00:00"
```

## Troubleshooting

- **Server won't start**: Check `journalctl -u symphony -n 50` for error messages.
- **Permission denied**: Verify `ReadWritePaths` in the service file includes all directories Symphony needs to write to.
- **Env vars not loaded**: Confirm `/etc/symphony/.env` exists and has correct permissions (`600`).
- **Port conflict**: Change `SYMPHONY_PORT` in `/etc/symphony/.env` and restart.
