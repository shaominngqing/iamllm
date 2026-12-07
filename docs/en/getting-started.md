# Self-hosting guide

[English](getting-started.md) · [简体中文](../zh-CN/getting-started.md)

This guide turns a clean Linux server into a public CloseAI instance over HTTPS. The default deployment uses only Docker, Caddy, and SQLite—no Supabase, Redis, PostgreSQL, or Python.

![Single-server CloseAI deployment](../images/deployment.en.svg)

All components can run on one machine. Caddy terminates HTTPS and flushes SSE immediately; CloseAI owns protocols, queues, and administration; SQLite persists in a Docker volume.

## 1. Requirements

- A Linux server that stays online. One CPU core and 1 GB RAM are enough to start.
- Docker Engine and Docker Compose v2.
- A domain name resolving to the server's public IP.
- Public `80/tcp` and `443/tcp`; port `8000` does not need public access.
- A computer for the web console; the mobile app is optional.

Without a domain, test over HTTP on a trusted LAN. Never send administrator credentials or API keys over plaintext internet connections.

## 2. Get the source

Download a release or clone your fork, then:

```bash
cd closeai
cp .env.production.example .env.production
chmod 600 .env.production
```

Never commit `.env.production`.

## 3. Generate secrets

Run each command independently and use every result once:

```bash
echo "sk-$(openssl rand -hex 32)"
openssl rand -hex 32
openssl rand -base64 24
openssl rand -hex 32
```

Assign them to:

```dotenv
CLOSEAI_API_KEY=sk-...
CLOSEAI_ADMIN_API_TOKEN=...
CLOSEAI_ADMIN_PASSWORD=...
CLOSEAI_SESSION_SECRET=...
```

| Setting | Purpose | Share? |
| --- | --- | --- |
| `CLOSEAI_API_KEY` | Unlimited environment owner key | No |
| `CLOSEAI_ADMIN_API_TOKEN` | Emergency/automation Admin API access | No |
| `CLOSEAI_ADMIN_PASSWORD` | Initial web administrator login | No |
| `CLOSEAI_SESSION_SECRET` | Signs administrator sessions | No |

Set public identity separately:

```dotenv
CLOSEAI_ADMIN_USERNAME=admin
CLOSEAI_MODEL_NAME=closeai
CLOSEAI_PUBLIC_BASE_URL=https://llm.example.com
CLOSEAI_TIMEZONE=Asia/Shanghai
```

Use a short lowercase model identifier with letters, digits, and hyphens. The public URL must not end in `/v1`.

## 4. Start the service

```bash
docker compose up -d --build
docker compose ps
curl http://127.0.0.1:8000/health
```

Inspect startup logs with:

```bash
docker compose logs -f --tail=100 closeai
```

### Loopback and LAN binding

Compose binds the host port to `127.0.0.1:8000` by default. Caddy on the same server can reach it while internet and LAN devices cannot bypass the proxy. This is the recommended production configuration.

For temporary LAN testing:

```bash
CLOSEAI_BIND_IP=0.0.0.0 docker compose up -d
```

Compose interpolation reads the current shell or the project-root `.env`, not the service's `env_file: .env.production`. Changing only `CLOSEAI_BIND_IP` inside `.env.production` does not change host-port binding.

## 5. Add HTTPS

Install Caddy, copy the [example Caddyfile](../../deploy/Caddyfile.example), and replace the hostname:

```caddyfile
llm.example.com {
    reverse_proxy 127.0.0.1:8000 {
        flush_interval -1
    }
    encode zstd gzip
}
```

`flush_interval -1` forwards SSE chunks immediately rather than buffering human replies.

After DNS resolves to the server, reload Caddy and verify:

```bash
curl https://llm.example.com/health
```

For Nginx, disable buffering and extend timeouts:

```nginx
location / {
    proxy_pass http://127.0.0.1:8000;
    proxy_http_version 1.1;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 600s;
    proxy_send_timeout 600s;
}
```

## 6. Complete initial setup

Open `https://llm.example.com/admin` and sign in with `CLOSEAI_ADMIN_USERNAME` and `CLOSEAI_ADMIN_PASSWORD`.

Recommended order:

1. **Service & devices:** confirm public URL, model identifier, and caller-visible profile.
2. **Automation:** configure off-hours messages, common answers, and quick replies.
3. **API keys:** create and save the first managed `sk-` key.
4. **Visitor chat:** send a message from /chat.
5. **Conversation desk:** send one chunk, then an empty message to finish.

A managed key is displayed once. If lost, revoke it and create another instead of searching the database for plaintext.

![Real CloseAI conversation desk](../images/web-inbox.jpg)

An empty queue after first startup is expected. The web page does not need to remain open for the model API to work; realtime events add new requests whenever it is open.

## 7. Verify model access

```bash
export CLOSEAI_URL=https://llm.example.com
export CLOSEAI_KEY=sk-your-managed-key

curl "$CLOSEAI_URL/v1/models" \
  -H "Authorization: Bearer $CLOSEAI_KEY"
```

Send a non-streaming request:

```bash
curl "$CLOSEAI_URL/v1/chat/completions" \
  -H "Authorization: Bearer $CLOSEAI_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "closeai",
    "messages": [{"role": "user", "content": "Reply with: deployment works"}]
  }'
```

The command waits for a human answer. Add `-N` and `"stream": true` to observe every chunk.

![CloseAI visitor chat](../images/web-playground.jpg)

Visitors can open `/chat` without an account, choose a nickname, and send text, images, or files. The web and mobile inboxes show the sender and receive the same request.

## 8. Connect a phone

Choose **Service & devices → Connect a device** in the web console and scan the QR code in the app. It carries the instance URL and an eight-digit, single-use code valid for ten minutes. Each paired device has independently revocable credentials.

If iOS asks to allow network access, allow it. When the first DNS lookup fails, the app keeps the scanned code and retries automatically. After the wait, tap the retry action to reuse the same code. Generate a fresh code in the console if the app reports that the code expired.

See [Flutter mobile administration](flutter-mobile.md) for local runs and release preparation.

## 9. Next steps

- [Configure Claude Code, OpenCode, and SDKs](client-integration.md)
- [Set up backups, upgrades, and key rotation](operations.md)
- [Review protocol differences](api-compatibility.md)
- [Understand the architecture](architecture.md)
