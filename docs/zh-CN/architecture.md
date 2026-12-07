# 架构

[English](../en/architecture.md) · [简体中文](architecture.md)

CloseAI 是单服务、客户端分离的自托管应用。Go 服务拥有全部业务状态；React 和 Flutter 只通过版本化 HTTP 契约访问它。

```text
Model clients ─── vendor APIs ─┐
React / Flutter ── Admin API ──┴─ httpapi → application → repository → SQLite WAL
```

## 从源码追踪一次流式回复

1. [服务入口](../../cmd/closeai/main.go)打开 SQLite，把同一个 Store 传给请求服务 `Service` 和管理服务 `ControlService`，启动自动回复及已配置的 Webhook、APNs 通知任务，再注册 [HTTP 路由](../../internal/transport/httpapi/server.go)。
2. 模型请求进入对应协议的 HTTP 处理函数。以 [Responses](../../internal/transport/httpapi/responses.go) 为例，[协议转换](../../internal/protocol/normalize.go)生成 `domain.RequestInput`，[Service.CreateRequest](../../internal/application/service.go) 匹配自动回复规则，[SQLite 仓储](../../internal/repository/sqlite/store.go)将请求和 `request.created` 事件写入同一事务。
3. Web [收件箱](../../web/src/pages/inbox_page.tsx)和 Flutter [收件箱](../../mobile/lib/screens/inbox_screen.dart)通过管理端 SSE 收到事件后刷新队列。操作员在 [Web 会话详情](../../web/src/pages/conversation.tsx)或 [Flutter 会话详情](../../mobile/lib/screens/conversation_screen.dart)提交回复，[Admin API](../../internal/transport/httpapi/admin_conversations.go)接收分段文本和完成操作。
4. 模型连接上的 [followTextStream](../../internal/transport/httpapi/stream.go) 按位置读取新增分段，协议处理函数将其编码为调用方期待的 SSE 事件。模型输出与管理端的队列通知走两条独立连接。

修改设备登录、配对或令牌刷新时，从 [ControlService](../../internal/application/control.go)、[Web API 客户端](../../web/src/api.ts)和 [Flutter APIClient](../../mobile/lib/api_client.dart) 入手。Flutter 的设备凭据由 [SessionStore](../../mobile/lib/session_store.dart) 持久化。

## 为什么使用 Go + SQLite

- Go 可以编译成单二进制，协议流和长连接不依赖解释器进程，适合别人拿 Docker 直接部署。
- SQLite WAL 对“一位真人模型、一个服务实例”的写入规模足够，并让备份和迁移保持简单。
- React 管理台编译成静态资源后嵌入 Go，不需要单独部署前端。
- Flutter 共用一套 iOS/Android 代码，通过 Admin API 工作，不直连数据库。

仓储层用接口隔离，未来若需要真正的多实例水平扩容，可以增加 PostgreSQL 实现；在那之前不为单人项目引入外部数据库服务、消息队列和分布式锁。

## 领域与状态

各协议的生成请求先归一化为 `domain.RequestInput`，再创建 `HumanRequest`。应用服务负责同步等待、超时结算和自动回复。HTTP 层负责在流式连接上跟踪进度并发送事件。

请求状态只有：

- `pending`：客户端仍在等待或后台任务尚未回答。
- `answered`：文字或工具调用已完成。
- `expired`：异步任务过期且没有可返回内容。

人工 chunk 带调用端生成的 `chunk_id`。数据库对 `(request_id, chunk_id)` 建唯一索引，因此网络重试不会重复写入。追加 chunk 时若传入 `operator_id`，服务会先为该操作员获取或续期 30 秒回答租约。

## 大上下文性能

队列列表只查询摘要列，不读取 `messages_json` 或 `tools_json`。请求详情也只返回：

- 清理掉系统块后的用户可见聊天；
- 工具名称、简短说明和参数数量；
- 附件的受保护读取地址。

服务端从完整记录生成详情。客户端打开“原始上下文”时，才通过单独的接口下载完整 system prompt、工具 schema 和原始消息。该接口支持 gzip。

## 实时与恢复

- 模型输出使用各厂商原生 SSE 事件。
- 管理端事件使用 `/admin/api/v1/events`，事件 ID 单调递增。
- Web 与 Flutter 使用 `Last-Event-ID` 续接事件。Web 收件箱还会每 5 秒刷新队列。Flutter 收件箱随请求事件刷新，打开的会话详情每 2 秒检查更新。
- 队列使用稳定游标分页，不使用会在并发插入时漂移的 offset。
- 管理回复 chunk 幂等；草稿和已读状态由服务器统一保存，Web 与 Flutter 可无缝接力。

## 身份与密钥

- 模型 API：环境总钥匙或托管 `sk-` API Key。
- 网页首次登录：管理员用户名和密码。
- 手机首次登录：网页生成包含实例地址与 8 位一次性码的二维码；配对码 10 分钟有效且仅可使用一次。
- 设备 access token 15 分钟过期；refresh token 每次刷新都会轮换，可按设备撤销。
- 托管 Key 与 refresh token 只存 HMAC-SHA256，不存可还原明文。

## 数据演进

SQLite schema 嵌入二进制并在启动时串行初始化。当前项目只包含一份最新基线 schema；版本正式发布后再从该基线追加向前迁移。

当前部署模型明确为单实例。要增加 PostgreSQL 时，应为 SQLite 和 PostgreSQL 运行同一组仓储契约测试，并在提供多实例前加入跨进程事件总线和租约一致性，不能只替换 SQL 驱动就宣称支持水平扩容。
