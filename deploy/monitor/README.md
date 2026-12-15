# TryJobs VPS monitor

This optional systemd timer checks disk usage, the public readiness endpoint,
and fresh scheduler work every five minutes. It writes to journald and can send
deduplicated alerts to any JSON webhook.

Install the three files under `/usr/local/lib/tryjobs` and `/etc/systemd/system`,
then create `/etc/tryjobs-monitor.env`:

```dotenv
TRYJOBS_INSTALL_DIR=/home/tryjobs-test/tryjobs
TRYJOBS_COMPOSE_PROJECT=tryjobs
TRYJOBS_DISK_THRESHOLD_PERCENT=85
TRYJOBS_READY_URL=https://careers.example.com/api/health/ready
# Optional: Discord/Slack-compatible JSON webhook.
TRYJOBS_ALERT_WEBHOOK_URL=
```

For future external backups, set `TRYJOBS_EXTERNAL_BACKUP_STATUS_FILE` to a file
updated only after a successful upload. The monitor alerts if it is older than
`TRYJOBS_EXTERNAL_BACKUP_MAX_AGE_SECONDS` (26 hours by default).
