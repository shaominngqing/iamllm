import {Attachment,encodeFile} from "../attachment";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import type { Message, Part, QuickReply, RequestItem } from "../types";
import { Icon, relative, sourceLabel } from "../ui";

export function Conversation({
  item,
  refresh,
  onDone,
  notify,
  onBack,
}: {
  item: RequestItem;
  refresh: () => void;
  onDone: (answered: RequestItem) => void;
  notify: (s: string) => void;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<"chat" | "run" | "raw">("chat"),
    [files,setFiles]=useState<File[]>([]),
    [raw, setRaw] = useState<Message[]>([]),
    [quickReplies, setQuickReplies] = useState<QuickReply[]>([]),
    [text, setText] = useState(""),
    [responseMode, setResponseMode] = useState<"text" | "tool">("text"),
    [toolName, setToolName] = useState(""),
    [toolArguments, setToolArguments] = useState("{}"),
    [sent, setSent] = useState(item.stream_chunk_count || 0),
    [busy, setBusy] = useState(false),
    [sendState, setSendState] = useState<"idle" | "sending" | "sent" | "failed">("idle"),
    [failedAction, setFailedAction] = useState<{ kind: "chunk"; content: string; id: string } | { kind: "complete" | "direct" } | null>(null),
    [optimisticChunk, setOptimisticChunk] = useState(""),
    [nearBottom, setNearBottom] = useState(true),
    [newBelow, setNewBelow] = useState(false),
    operator = useMemo(() => {
      let id = sessionStorage.getItem("closeai.operator");
      if (!id) {
        id = crypto.randomUUID().replaceAll("-", "");
        sessionStorage.setItem("closeai.operator", id);
      }
      return id;
    }, []),
    bottom = useRef<HTMLDivElement>(null),
    messageList = useRef<HTMLDivElement>(null),
    draftReady = useRef(false),
    lastSavedDraft = useRef(""),
    draftTimer = useRef<number | null>(null);

  function scrollToLatest(behavior: ScrollBehavior = "smooth") {
    bottom.current?.scrollIntoView({ behavior, block: "end" });
    setNearBottom(true);
    setNewBelow(false);
  }
  useEffect(() => {
    setSent(item.stream_chunk_count || 0);
    setRaw([]);
    setFiles([]);
    setText(item.status === "pending" ? item.draft || "" : "");
    lastSavedDraft.current = item.draft || "";
    draftReady.current = true;
    setSendState("idle");
    setFailedAction(null);
    setOptimisticChunk("");
    setNearBottom(true);
    setNewBelow(false);
    requestAnimationFrame(() => scrollToLatest("auto"));
  }, [item.id]);
  useEffect(() => {
    setSent(item.stream_chunk_count || 0);
  }, [item.stream_chunk_count]);
  useEffect(() => {
    if (!draftReady.current || item.status !== "pending") return;
    if (item.draft_device_id && item.draft_device_id !== operator && text === lastSavedDraft.current) {
      const incoming = item.draft || "";
      lastSavedDraft.current = incoming;
      setText(incoming);
    }
  }, [item.draft_updated_at]);
  useEffect(() => {
    if (!draftReady.current || item.status !== "pending" || text === lastSavedDraft.current) return;
    if (draftTimer.current) window.clearTimeout(draftTimer.current);
    draftTimer.current = window.setTimeout(async () => {
      const value = text;
      lastSavedDraft.current = value;
      try {
        await api.request(`/admin/api/v1/requests/${item.id}/draft`, {
          method: "PUT",
          body: JSON.stringify({ content: value, device_id: operator }),
        });
      } catch {
        if (lastSavedDraft.current === value) lastSavedDraft.current = "\u0000";
      }
    }, 650);
    return () => {
      if (draftTimer.current) window.clearTimeout(draftTimer.current);
    };
  }, [text, item.id, item.status, operator]);
  useEffect(() => {
    if (tab !== "chat") return;
    if (nearBottom) requestAnimationFrame(() => scrollToLatest());
    else setNewBelow(true);
  }, [item.stream_chunk_count, optimisticChunk, item.messages?.length]);
  useEffect(() => {
    api
      .request<{ items: QuickReply[] }>("/admin/api/v1/quick-replies")
      .then((value) => setQuickReplies(value.items))
      .catch(() => {});
  }, []);
  async function choose(next: "chat" | "run" | "raw") {
    setTab(next);
    if (next === "raw" && raw.length === 0) {
      try {
        const value = await api.request<{ messages: Message[] }>(
          `/admin/api/v1/requests/${item.id}/raw`,
        );
        setRaw(value.messages || []);
      } catch (e) {
        notify(e instanceof Error ? e.message : "原始上下文加载失败");
      }
    }
  }
  async function chunk(retryContent?: string) {
    if (busy) return;
    if(files.length) { await complete(); return; }
    const value = retryContent ?? text;
    if (!value.trim()) {
      if (sent === 0) {
        notify("第一下空回车不会结束——模型只是眨了眨眼。");
        return;
      }
      await complete();
      return;
    }
    const id = failedAction?.kind === "chunk" && failedAction.content === value ? failedAction.id : crypto.randomUUID();
    setBusy(true);
    setSendState("sending");
    setFailedAction(null);
    setOptimisticChunk(value);
    try {
      const result = await api.request<{ chunk: { position: number } }>(`/admin/api/v1/requests/${item.id}/chunks`, {
        method: "POST",
        body: JSON.stringify({
          chunk_id: id,
          content: value,
          operator_id: operator,
        }),
      });
      setText("");
      lastSavedDraft.current = "";
      setOptimisticChunk("");
      setSent((count) => Math.max(count, result.chunk.position));
      setSendState("sent");
      refresh();
    } catch (e) {
      setOptimisticChunk("");
      setSendState("failed");
      setFailedAction({ kind: "chunk", content: value, id });
    } finally {
      setBusy(false);
    }
  }
  async function complete() {
    setBusy(true);
    setSendState("sending");
    setFailedAction(null);
    try {
      const answered = await api.request<RequestItem>(`/admin/api/v1/requests/${item.id}/complete`, {
        method: "POST",
        body: JSON.stringify(files.length ? {operator_id:operator,text, files:await Promise.all(files.map(encodeFile))} : {}),
      });
      setSendState("sent");
      onDone(answered);
    } catch {
      setSendState("failed");
      setFailedAction({ kind: "complete" });
    } finally {
      setBusy(false);
    }
  }
  async function direct() {
    if(files.length) { await complete(); return; }
    if (responseMode === "text" && !text.trim()) return;
    setBusy(true);
    setSendState("sending");
    setFailedAction(null);
    try {
      let body: Record<string, unknown> = {
        content: text,
        operator_id: operator,
      };
      if (responseMode === "tool") {
        let argumentsValue: Record<string, unknown>;
        try {
          argumentsValue = JSON.parse(toolArguments);
        } catch {
          throw new Error("工具参数需要是合法 JSON");
        }
        body = {
          response_type: "tool_call",
          tool_name: selectedTool,
          tool_arguments: argumentsValue,
          operator_id: operator,
        };
      }
      const answered = await api.request<RequestItem>(`/admin/api/v1/requests/${item.id}/answer`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setSendState("sent");
      onDone(answered);
    } catch {
      setSendState("failed");
      setFailedAction({ kind: "direct" });
    } finally {
      setBusy(false);
    }
  }
  async function retryFailed() {
    if (!failedAction) return;
    if (failedAction.kind === "chunk") await chunk(failedAction.content);
    else if (failedAction.kind === "complete") await complete();
    else await direct();
  }
  const messages =
    tab === "chat" ? item.messages || [] : tab === "raw" ? raw : [];
  const availableTools = (item.tools || [])
    .map((tool) => (tool as { function?: { name?: string } }).function?.name)
    .filter((name): name is string => Boolean(name));
  const selectedTool = toolName || availableTools[0] || "";
  const streamedReply = [...(item.stream_chunks || [])]
    .sort((a, b) => a.position - b.position)
    .map((chunk) => chunk.content)
    .join("");
  const visibleReply = item.status === "answered"
    ? item.answer || streamedReply
    : streamedReply + optimisticChunk;
  return (
    <>
      <header className="conversationHead">
        <button className="mobileBack" onClick={onBack}><Icon name="back" /> 会话</button>
        <div>
          <small><span className={`stateDot ${item.status}`} /> {sourceLabel(item.source)} · {relative(item.created_at)}</small>
          <h2>{item.preview}</h2>
        </div>
        <div className="tabs">
          <button
            className={tab === "chat" ? "on" : ""}
            onClick={() => choose("chat")}
          >
            <Icon name="message" size={15} />聊天
          </button>
          <button
            className={tab === "run" ? "on" : ""}
            onClick={() => choose("run")}
          >
            <Icon name="activity" size={15} />运行记录
          </button>
          <button
            className={tab === "raw" ? "on" : ""}
            onClick={() => choose("raw")}
          >
            <Icon name="raw" size={15} />原始上下文
          </button>
        </div>
      </header>
      <div className="messageStage">
      <div className="messages" ref={messageList} onScroll={() => {
        const node = messageList.current;
        if (!node) return;
        const close = node.scrollHeight - node.scrollTop - node.clientHeight < 96;
        setNearBottom(close);
        if (close) setNewBelow(false);
      }}>
        {tab === "run" ? (
          <RunView item={item} />
        ) : messages.length ? (
          messages.map((m, i) => <Bubble message={m} key={i} />)
        ) : (
          <div className="mutedBox">这一视图没有内容。</div>
        )}
        {tab === "chat" && visibleReply && (
          <div className={`bubble assistant streamedReply ${sendState === "failed" ? "failed" : ""}`}>
            <small>{item.status === "pending" ? `你的回复 · ${sendState === "sending" ? "发送中" : sendState === "failed" ? "发送失败" : "已送达"}` : "助手"}</small>
            <p>{visibleReply}</p>
          </div>
        )}
        {tab==="chat" && Array.isArray(item.response?.content) && item.response.content.filter(p=>p.type!=="text").map((p,i)=><PartView key={i} part={p}/>)}
        {tab === "chat" && item.answer_source === "guest_stop" && <small className="replyStopped" role="status">访客已停止回复</small>}
        <div ref={bottom} />
      </div>
      {newBelow && <button className="jumpToLatest" onClick={() => scrollToLatest()}>↓ 新消息</button>}
      </div>
      {item.status === "pending" && (
        <div className="composer">
          <div className={`live ${item.client_online ? "connected" : ""}`}>
            <span><i className={item.client_online ? "online" : "idle"} />
              <b>{item.client_online ? "客户端正在等待" : "客户端暂时离线"}</b>
              <small>{item.client_online ? "你发送的每一段都会实时抵达" : "回复会保存，重连后继续送达"}</small>
            </span>
            <em>{sent ? `已发送 ${sent} 段` : "尚未开始"}</em>
          </div>
          {quickReplies.length > 0 && (
            <div className="quickReplies">
              {quickReplies.map((reply) => (
                <button
                  key={reply.id}
                  onClick={() => {
                    setResponseMode("text");
                    setText(reply.content);
                  }}
                >
                  {reply.title}
                </button>
              ))}
            </div>
          )}
          {availableTools.length > 0 && sent === 0 && (
            <div className="replyMode">
              <button
                className={responseMode === "text" ? "on" : ""}
                onClick={() => setResponseMode("text")}
              >
                <Icon name="message" size={14} />文字回答
              </button>
              <button
                className={responseMode === "tool" ? "on" : ""}
                onClick={() => setResponseMode("tool")}
              >
                <Icon name="bolt" size={14} />调用客户端工具
              </button>
            </div>
          )}
          {responseMode === "tool" && availableTools.length > 0 ? (
            <div className="toolComposer">
              <label>
                工具
                <select
                  value={selectedTool}
                  onChange={(e) => setToolName(e.target.value)}
                >
                  {availableTools.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
              <label>
                参数 JSON
                <textarea
                  value={toolArguments}
                  onChange={(e) => setToolArguments(e.target.value)}
                  placeholder='{"path":"README.md"}'
                />
              </label>
              <p>
                服务只把调用指令返回给客户端；工具会在 Codex、Claude Code 或
                OpenCode 那一端执行。
              </p>
            </div>
          ) : (
            <div className="composerInput">
              <textarea
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  if (sendState === "failed") {
                    setSendState("idle");
                    setFailedAction(null);
                  }
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    chunk();
                  }
                }}
                placeholder={sent ? "继续写下一段，或空白 Enter 结束回答" : "像聊天一样写下第一段回复…"}
              />
              <span><kbd>Enter</kbd> 发送当前段 · <kbd>Shift</kbd> + <kbd>Enter</kbd> 换行</span>
            </div>
          )}
          {item.source==="guest_chat" && <div className="replyFiles">
            <label>＋ 添加附件<input aria-label="选择回复附件" type="file" multiple disabled={busy} onChange={e=>{
              const picked=[...files,...Array.from(e.target.files || [])];e.target.value="";
              if(picked.length>8 || picked.reduce((n,f)=>n+f.size,0)>8*1024*1024) {notify("一次最多 8 个附件，合计 8 MB");return}
              setFiles(picked);
            }}/></label>
            {files.map((f,i)=><button key={i} disabled={busy} onClick={()=>setFiles(files.filter((_,j)=>j!==i))} aria-label={"移除 "+f.name}>{f.name} ×</button>)}
          </div>}
          <div className="composerActions">
            <span className={`sendFeedback ${sendState}`}>
              {sendState === "sending" && "正在发送…"}
              {sendState === "sent" && "✓ 已送达"}
              {sendState === "failed" && <>发送失败 <button onClick={retryFailed}>重试</button></>}
            </span>
            <button
              className="ghost"
              onClick={direct}
              disabled={
                busy || sent > 0 || (responseMode === "tool" && !selectedTool)
              }
            >
              {responseMode === "tool" ? "返回工具调用" : "整段发送并结束"}
            </button>
            {responseMode === "text" && (
              <button className="primaryAction" onClick={() => chunk()} disabled={busy}>
                {files.length ? "发送附件并结束" : text.trim() ? <>发送这一段 <Icon name="send" size={15} /></> : sent ? <>结束回答 <Icon name="check" size={15} /></> : "等待输入"}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
function Bubble({ message }: { message: Message }) {
  const user = message.role === "user";
  return (
    <div className={`bubble ${user ? "user" : "assistant"}`}>
      <small>{user ? (message.name || "用户") : "CloseAI"}</small>
      {typeof message.content === "string" ? (
        <p>{message.content}</p>
      ) : Array.isArray(message.content) ? (
        message.content.map((p, i) => <PartView part={p} key={i} />)
      ) : (
        <p className="muted">空内容</p>
      )}
    </div>
  );
}
const adminBlob=(path:string)=>api.attachment(path);
function PartView({part}:{part:Part}) {
  if(part.type.includes("text")) return <p>{part.text}</p>;
  const image=part.type.includes("image");
  const src=image ? typeof part.image_url==="string" ? part.image_url : part.image_url?.url : part.file?.url;
  const name=part.filename || part.file?.filename || (image?"图片":"文件附件");
  if(src?.startsWith("/admin/api/v1/requests/")) return <Attachment key={src} src={src} load={adminBlob} name={name} image={image}/>;
  if(image && src && /^(https?:\/\/|data:image\/)/i.test(src)) return <Attachment key={src} src={src} name={name} image/>;
  return <div className="fileCard">{name}</div>;
}
function RunView({ item }: { item: RequestItem }) {
  return (
    <div className="run">
      <div>
        <b>协议来源</b>
        <span>
          {sourceLabel(item.source)} · {item.model}
        </span>
      </div>
      <div>
        <b>上下文体积</b>
        <span>{item.context_chars.toLocaleString()} 字符</span>
      </div>
      <div>
        <b>工具定义 / 调用</b>
        <span>{item.tool_count} 项</span>
      </div>
      <div>
        <b>回复传输</b>
        <span>{item.stream_chunk_count > 0 ? `${item.stream_chunk_count} 个 chunk · 聊天中合并为一条` : "整段返回"}</span>
      </div>
      {item.stream_chunks && item.stream_chunks.length > 0 && (
        <details>
          <summary>查看流式传输明细</summary>
          <pre>{[...item.stream_chunks]
            .sort((a, b) => a.position - b.position)
            .map((chunk) => `#${chunk.position}  ${chunk.content}`)
            .join("\n")}</pre>
        </details>
      )}
      {item.tools?.map((tool, i) => (
        <details key={i}>
          <summary>工具 {i + 1}</summary>
          <pre>{JSON.stringify(tool, null, 2)}</pre>
        </details>
      ))}
    </div>
  );
}
