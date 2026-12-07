# Architecture

[English](architecture.md) · [简体中文](../zh-CN/architecture.md)

CloseAI is a self-hosted single service with separate clients. The Go process owns business state; React and Flutter use only versioned HTTP contracts.

```text
Model clients ─── vendor APIs ─┐
React / Flutter ── Admin API ──┴─ httpapi → application → repository → SQLite WAL
```

## Trace a streamed reply through the code

1. The [server entry point](../../cmd/closeai/main.go) opens SQLite, passes the same store to `Service` and `ControlService`, starts automation and the configured Webhook and APNs senders, and registers the [HTTP routes](../../internal/transport/httpapi/server.go).
2. Each model request enters its protocol handler. For [Responses](../../internal/transport/httpapi/responses.go), the [protocol adapter](../../internal/protocol/normalize.go) produces a `domain.RequestInput`. [Service.CreateRequest](../../internal/application/service.go) matches auto-reply rules. The [SQLite store](../../internal/repository/sqlite/store.go) writes the request and its `request.created` event in one transaction.
3. The [web inbox](../../web/src/pages/inbox_page.tsx) and [Flutter inbox](../../mobile/lib/screens/inbox_screen.dart) refresh the queue when an admin SSE event arrives. Operators send chunks and complete a reply from the [web conversation](../../web/src/pages/conversation.tsx) or [Flutter conversation](../../mobile/lib/screens/conversation_screen.dart) through the [Admin API](../../internal/transport/httpapi/admin_conversations.go).
4. On the model connection, [followTextStream](../../internal/transport/httpapi/stream.go) reads new chunks by position. The protocol handler encodes them as vendor-specific SSE events. Model output and admin queue notifications use separate connections.

For device login, pairing, and token refresh, start with [ControlService](../../internal/application/control.go), the [web API client](../../web/src/api.ts), and the [Flutter APIClient](../../mobile/lib/api_client.dart). Flutter persists device credentials through [SessionStore](../../mobile/lib/session_store.dart).

## Why Go and SQLite

- Go produces one binary and handles protocol streams and long-lived connections without an interpreter runtime.
- SQLite WAL is sufficient for one human model and one service instance while keeping deployment and backup simple.
- The compiled React console is embedded in the Go binary, so the web frontend is not deployed separately.
- Flutter shares one iOS/Android codebase and uses the Admin API instead of the database.

Repository interfaces leave room for a future PostgreSQL implementation. Until real horizontal scaling is required, CloseAI does not add an external database, queue, or distributed lock to a single-person deployment.

## Domain and state

Generation requests are normalized to `domain.RequestInput` before the application creates a `HumanRequest`. The application service waits for synchronous replies, settles timeouts, and runs automation. The HTTP layer follows progress and sends events on streaming connections.

A request is one of:

- `pending`: a client is waiting or an asynchronous job has no answer yet;
- `answered`: text or a tool call completed;
- `expired`: an asynchronous job expired without returnable content.

Human chunks carry caller-generated `chunk_id` values. A unique `(request_id, chunk_id)` database index makes retries idempotent. When a chunk includes an `operator_id`, the server acquires or renews a 30-second answer lease for that operator before appending the chunk.

## Large-context performance

Queue queries select summary columns. The server reads the full record to produce a detail view with cleaned messages, compact tool metadata, and protected attachment URLs. When an administrator opens **Raw context**, the client downloads the full system prompts, tool schemas, and original messages from a separate endpoint that supports gzip.

This keeps large Codex, Claude Code, and other agent prompts out of the main rendering path.

## Realtime and recovery

- Model output uses each vendor's native SSE event shape.
- Administrative events use `/admin/api/v1/events` with monotonically increasing IDs.
- Web and Flutter resume events with `Last-Event-ID`. The web inbox also refreshes the queue every five seconds. The Flutter inbox refreshes on request events, and an open conversation checks for updates every two seconds.
- Queue pagination uses stable cursors rather than offsets that drift under concurrent inserts.
- Reply chunks are idempotent; drafts and read state live on the server for cross-device handoff.

## Identity and credentials

- Model API: the environment owner key or a managed `sk-` key.
- Initial web login: administrator username and password.
- Initial mobile login: a QR code containing the instance URL and an eight-character one-time pairing code.
- Device access tokens expire after 15 minutes; refresh tokens rotate on use and can be revoked per device.
- Managed keys and refresh tokens are stored as HMAC-SHA256 hashes, never recoverable plaintext.

## Data evolution

The SQLite schema is embedded and initialized serially at startup. The pre-release repository contains one current baseline schema. Once a stable version is published, later changes must add forward migrations.

The current deployment model is explicitly single-instance. A real PostgreSQL option must run the same repository contract tests and ship with a cross-process event bus and consistent answer leases before claiming horizontal scaling.
