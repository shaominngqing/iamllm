# Operations

[English](operations.md) · [简体中文](../zh-CN/operations.md)

CloseAI defaults to one Go service and SQLite. Operations should keep four things reliable: HTTPS, persistence, backups, and secret management.

![Single-server CloseAI deployment](../images/deployment.en.svg)

## Health and logs

```bash
curl https://llm.example.com/health
docker compose ps
docker compose logs --tail=200 closeai
```

The container has its own health check. Inactivity does not suspend a self-hosted server; configuration and SQLite remain available while the host and container run.

## Data location

Compose uses the `closeai-data` named volume:

```text
/data/iamllm.db
/data/iamllm.db-wal
/data/iamllm.db-shm
```

Container restart, image rebuild, and `docker compose down` preserve the volume. These commands delete data and should not be used unless deletion is intended:

```bash
docker compose down -v
docker volume rm iamllm_iamllm-data
```

The default Docker volume name is `iamllm_iamllm-data`. To select an existing volume, set `CLOSEAI_DATA_VOLUME` in the Compose environment. Run `docker compose config --volumes` to inspect the Compose volume declarations.

## Online backup

If the image contains the SQLite CLI:

```bash
docker compose exec closeai \
  sqlite3 /data/iamllm.db '.backup /data/closeai-backup.db'

docker compose cp \
  closeai:/data/closeai-backup.db \
  ./closeai-backup-$(date +%Y%m%d-%H%M%S).db
```

Backups contain conversations, key hashes, automation, and device records. Encrypt them and restrict access.

### Cold backup

If SQLite CLI is unavailable, stop the service before copying the database:

```bash
docker compose stop closeai
```

Copying while the service runs requires `iamllm.db`, `iamllm.db-wal`, and `iamllm.db-shm` together; otherwise the backup may be inconsistent.

## Restore

1. Stop the service.
2. Preserve a copy of the current database.
3. Restore the backup to `/data/iamllm.db` inside the volume.
4. Ensure container user UID `10001` owns the file.
5. Start the service and test `/health`, administrator login, and conversation history.

Restore overwrites state. Never perform it without preserving the current database first.

## Upgrade

Back up, then rebuild from the new source:

```bash
docker compose build --pull closeai
docker compose up -d closeai
docker compose logs -f --tail=100 closeai
```

The process initializes the database schema at startup. Released schema changes must use forward migrations and must not require manual SQL.

If health fails, preserve logs and backup, then return to the previous image. Do not repeatedly delete the data volume as a repair strategy.

## SSE and reverse proxies

Human answers may wait for minutes and every chunk should reach callers immediately. A proxy must:

- disable response buffering and caching;
- use a read timeout longer than `CLOSEAI_RESPONSE_TIMEOUT_SECONDS`;
- preserve HTTP/1.1 long-lived connections;
- accept request bodies large enough for images and files.

Caddy:

```caddyfile
reverse_proxy 127.0.0.1:8000 {
    flush_interval -1
}
```

Nginx:

```nginx
proxy_http_version 1.1;
proxy_buffering off;
proxy_cache off;
proxy_read_timeout 600s;
proxy_send_timeout 600s;
```

CDNs can impose their own duration and body limits. If a connection always closes at the same time, compare a direct reverse-proxy request with the CDN path.

## Timeouts and automatic streaming

```dotenv
CLOSEAI_RESPONSE_TIMEOUT_SECONDS=300
CLOSEAI_STREAM_IDLE_TIMEOUT_SECONDS=120
CLOSEAI_STREAM_CHUNK_DELAY_MS=10
CLOSEAI_STREAM_CHUNK_CHARS=3
```

- `RESPONSE_TIMEOUT`: total time available for an answer flow.
- `STREAM_IDLE_TIMEOUT`: maximum gap between chunks after streaming begins.
- `STREAM_CHUNK_DELAY_MS` / `CHARS`: cadence for automatic replies.

Client, proxy, and server timeouts all apply; the shortest layer wins.

## Key rotation

For a managed key, create a replacement, let callers switch, then revoke the old key.

For environment secrets:

1. generate new values and update `.env.production`;
2. recreate or restart the service;
3. verify administrator login and model calls;
4. remove old values from shell history, temporary files, and chats.

Changing the session secret signs web users out. Changing device-authentication secrets may require phone pairing again.

## Device management

The console records device name, platform, model, connection time, last activity, last operation, and token status. Revoke a lost device immediately. Device revocation and model API-key revocation are separate controls.

## Notifications

An optional self-hosted notification gateway can receive new-pending-request alerts:

```dotenv
CLOSEAI_NOTIFICATION_WEBHOOK_URL=https://notify.example.com/closeai
CLOSEAI_NOTIFICATION_WEBHOOK_TIMEOUT_SECONDS=5
```

The webhook is an alert path, not an authentication channel. Do not include owner secrets or complete private context unless you explicitly trust that data boundary.

## iOS APNs

1. Create an APNs key authorized for your app’s topic and environment. Store its `.p8` file on the server and grant read access to the service account. [Apple provider key guide](https://developer.apple.com/documentation/usernotifications/establishing-a-token-based-connection-to-apns)
2. Set these variables in the server environment. A development-signed Release build uses `sandbox`. Use `production` for a build signed with the production entitlement. Each CloseAI instance sends to one APNs environment and topic.

```dotenv
CLOSEAI_APNS_KEY_FILE=/run/secrets/closeai-apns.p8
CLOSEAI_APNS_KEY_ID=<Apple Key ID>
CLOSEAI_APNS_TEAM_ID=<Apple Team ID>
CLOSEAI_APNS_TOPIC=<iOS bundle ID>
CLOSEAI_APNS_ENVIRONMENT=sandbox
```

3. For Compose, add the following read-only bind mount to `compose.override.yaml`, make the key readable by UID 10001, then run `docker compose up -d closeai`. For systemd, set `CLOSEAI_APNS_KEY_FILE` to the host path readable by the service user and restart the service after updating its environment.

```yaml
services:
  closeai:
    volumes:
      - /etc/closeai/apns.p8:/run/secrets/closeai-apns.p8:ro
```

4. Allow notifications on a paired iPhone, put the app in the background, and send a message from `/chat`. A generic alert should open that conversation when tapped. If no alert appears, check iOS notification permissions and the server logs for `APNs configuration failed` or `APNs send failed`. Verify the team ID, bundle ID, and APNs environment.

## Single-instance limit

Unsupported configurations include:

- several containers writing one SQLite file;
- SQLite on a network filesystem without reliable POSIX locking;
- replacing only the database driver and claiming horizontal scaling.

True multi-instance operation requires a PostgreSQL repository, cross-process events, and consistent answer leases. Until then, one instance with reliable backup is the supported design.

## Troubleshooting order

1. Check `/health`.
2. Inspect `docker compose logs` for configuration or database errors.
3. Call `/v1/models` with a managed key to test authentication.
4. Bypass the CDN and test SSE through the reverse proxy only.
5. Inspect the conversation run log for client-internal requests.
6. Compare client, proxy, and server timeouts.
7. Back up before any repair that writes data.
