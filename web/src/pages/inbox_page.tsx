import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import type { RequestItem } from "../types";
import { Conversation } from "./conversation";
import { compact, ConversationEmpty, Empty, Icon, PageHead, relative, sourceLabel, stateLabel, Toast } from "../ui";

type Selection = { id: string; pendingAtOpen: Set<string> };

export function InboxPage({ onPending }: { onPending: (n: number) => void }) {
  const [items, setItems] = useState<RequestItem[]>([]),
    [selection, setSelection] = useState<Selection | null>(null),
    [detail, setDetail] = useState<RequestItem | null>(null),
    [detailVersion, refreshDetail] = useState(0),
    [filter, setFilter] = useState("pending"),
    [search, setSearch] = useState(""),
    [notice, setNotice] = useState(""),
    [notificationPermission, setNotificationPermission] = useState<NotificationPermission | "unsupported">(
      typeof Notification === "undefined" ? "unsupported" : Notification.permission,
    );
  const pendingIds = useRef(new Set<string>());
  const selected = selection?.id;
  function select(id: string) {
    setSelection({ id, pendingAtOpen: pendingIds.current });
  }
  const listRequest = useRef<AbortController | null>(null);
  async function load(quiet = false) {
    if (listRequest.current) return;
    const controller = new AbortController();
    listRequest.current = controller;
    try {
      const items:RequestItem[]=[];
      let cursor="";
      do {
        const data=await api.request<{items: RequestItem[];next_cursor:string}>(`/admin/api/v1/requests?status=${filter}&limit=200&cursor=${encodeURIComponent(cursor)}`,{signal:controller.signal});
        items.push(...data.items);
        cursor=data.next_cursor;
      }while(cursor);
      if (controller.signal.aborted) return;
      setItems(items);
      if (filter === "pending") {
        pendingIds.current = new Set(items.map(item => item.id));
        onPending(items.length);
      }
      if (items.length) {
        setSelection(current => current ?? { id: items[0].id, pendingAtOpen: pendingIds.current });
      }
    } catch (e) {
      if (!quiet && !controller.signal.aborted) setNotice(e instanceof Error ? e.message : "加载失败");
    } finally {
      if (listRequest.current === controller) listRequest.current = null;
    }
  }
  useEffect(() => {
    load();
    const timer = setInterval(() => load(true), 5000);
    return () => {
      clearInterval(timer);
      listRequest.current?.abort();
      listRequest.current = null;
    };
  }, [filter]);
  const listed = items.find((item) => item.id === selected);
  useEffect(() => {
    if (!selected) {
      setDetail(null);
      return;
    }
    if (listed && !listed.read_at) {
      const readAt = Date.now();
      setItems((current) => current.map((item) => item.id === selected ? { ...item, read_at: readAt } : item));
      api.request<RequestItem>(`/admin/api/v1/requests/${selected}/read`, {
        method: "PUT",
        body: "{}",
      }).catch(() => {});
    }
    const controller = new AbortController();
    api
      .request<RequestItem>(`/admin/api/v1/requests/${selected}`, { signal: controller.signal })
      .then(item => { if (!controller.signal.aborted) setDetail(item); })
      .catch((e) => { if (!controller.signal.aborted) setNotice(e.message); });
    return () => controller.abort();
  }, [selected, detailVersion, listed?.status]);
  useEffect(() => {
    let closed = false;
    const controller = new AbortController();
    (async () => {
      let lastEventID = sessionStorage.getItem("closeai.last-event-id") || "";
      while (!closed) {
        try {
          const headers: Record<string, string> = {
            Authorization: `Bearer ${api.access}`,
          };
          if (lastEventID) headers["Last-Event-ID"] = lastEventID;
          let response = await fetch("/admin/api/v1/events", {
            headers,
            signal: controller.signal,
          });
          if (response.status === 401 && api.refreshToken) {
            await api.refresh();
            headers.Authorization = `Bearer ${api.access}`;
            response = await fetch("/admin/api/v1/events", {
              headers,
              signal: controller.signal,
            });
          }
          if (!response.ok) throw new Error("事件连接失败");
          const reader = response.body?.getReader(),
            decoder = new TextDecoder();
          let buffer = "";
          while (reader && !closed) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const events = buffer.split("\n\n");
            buffer = events.pop() || "";
            for (const event of events) {
              const lines = event.split("\n");
              const id = event
                .split("\n")
                .find((line) => line.startsWith("id:"))
                ?.slice(3)
                .trim();
              if (id) {
                lastEventID = id;
                sessionStorage.setItem("closeai.last-event-id", id);
              }
              const eventType = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
              const data = lines.find((line) => line.startsWith("data:"))?.slice(5).trim();
              if (eventType === "request.created" && data && typeof Notification !== "undefined" && Notification.permission === "granted") {
                try {
                  const parsed = JSON.parse(data) as { resource_id?: string; payload?: { preview?: string; automated?: boolean } };
                  if (!parsed.payload?.automated && document.hidden) {
                    const alert = new Notification("有一条新消息", {
                      body: parsed.payload?.preview || "有人正在等你的回答",
                      tag: parsed.resource_id || "closeai-request",
                    });
                    alert.onclick = () => {
                      window.focus();
                      setFilter("pending");
                      if (parsed.resource_id) setSelection({ id: parsed.resource_id, pendingAtOpen: pendingIds.current });
                      alert.close();
                    };
                  }
                } catch {}
              }
            }
            if (!closed && events.some((event) => event.includes("request."))) {
              await load(true);
              if (!closed) refreshDetail((version) => version + 1);
            }
          }
        } catch {
          if (!closed)
            await new Promise((resolve) => window.setTimeout(resolve, 1200));
        }
      }
    })();
    return () => {
      closed = true;
      controller.abort();
    };
  }, [filter]);
  useEffect(() => {
    if (filter !== "pending" || !selection?.id || detail?.id !== selection.id || detail.status === "pending") return;
    if (items.some(item => item.id === selection.id)) return;
    const next = items.find(item => item.status === "pending" && !selection.pendingAtOpen.has(item.id));
    if (next) setSelection({ ...selection, id: next.id });
  }, [filter, selection, detail, items]);
  const unread = items.filter((item) => !item.read_at).length;
  useEffect(() => {
    document.title = unread > 0 ? `(${unread}) CloseAI` : "CloseAI";
    return () => { document.title = "CloseAI"; };
  }, [unread]);
  async function enableNotifications() {
    if (typeof Notification === "undefined") {
      setNotice("当前浏览器不支持桌面提醒");
      return;
    }
    if (Notification.permission === "denied") {
      setNotice("浏览器已关闭提醒，请在网站设置里重新允许");
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    setNotice(permission === "granted" ? "新消息提醒已打开" : "没有开启提醒，也不影响实时同步");
  }
  const visibleItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return items;
    return items.filter((item) =>
      [item.preview, sourceLabel(item.source), item.model]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [items, search]);
  return (
    <section className="page inboxPage">
      <PageHead
        eyebrow="CONVERSATION DESK"
        title="会话工作台"
        subtitle="一眼看清谁在等，专心完成当前这一个回答。"
      >
        <div className="headStatus">
          <span className="livePill"><i className="online" /> 实时同步中</span>
          <button className={`iconButton ${notificationPermission === "granted" ? "enabled" : ""}`} title={notificationPermission === "granted" ? "新消息提醒已开启" : "开启新消息提醒"} onClick={enableNotifications}><Icon name="bell" /></button>
          <button className="iconButton" title="刷新" onClick={() => load()}><Icon name="refresh" /></button>
        </div>
      </PageHead>
      {notice && <Toast text={notice} close={() => setNotice("")} />}
      <div className={`workbench ${selected ? "hasSelection" : ""}`}>
        <div className="queue">
          <div className="queueTop">
            <div className="segmented">
              {["pending", "answered", "expired"].map((x) => (
                <button
                  className={filter === x ? "on" : ""}
                  onClick={() => {
                    if (x === filter) return;
                    setFilter(x);
                    setItems([]);
                    setSelection(null);
                  }}
                  key={x}
                >
                  {x === "pending" ? "待回答" : x === "answered" ? "已结束" : "已过期"}
                  {filter === x && items.length > 0 && <em>{items.length}</em>}
                </button>
              ))}
            </div>
            <label className="queueSearch"><Icon name="search" size={15} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索会话" /></label>
          </div>
          {visibleItems.length === 0 ? (
            <Empty search={Boolean(search)} />
          ) : (
            <div className="queueList">
            {visibleItems.map((item) => (
              <button
                className={`${selected === item.id ? "selected" : ""} ${!item.read_at ? "unread" : ""}`}
                onClick={() => select(item.id)}
                key={item.id}
              >
                <span className="queueMeta">
                  <b><i className={`stateDot ${item.status}`} />{stateLabel(item)}</b>
                  <time>{relative(item.created_at)}</time>
                </span>
                <strong>{item.preview}</strong>
                {item.status === "pending" && item.draft && <p className="draftPreview"><b>草稿</b>{item.draft}</p>}
                <div className="chips">
                  <i>{sourceLabel(item.source)}</i>
                  {item.context_chars > 20000 && (
                    <i>{compact(item.context_chars)} 字符</i>
                  )}
                  {item.tool_count > 0 && <i>工具 {item.tool_count}</i>}
                  {item.attachment_count > 0 && (
                    <i>附件 {item.attachment_count}</i>
                  )}
                  <span className="queueArrow"><Icon name="chevron" size={15} /></span>
                </div>
              </button>
            ))}</div>
          )}
        </div>
        <div className="conversation">
          {selected && detail && (detail.id === selected || detail.status !== "pending") ? (
            <Conversation
              item={detail}
              key={detail.id}
              refresh={() => refreshDetail((version) => version + 1)}
              onDone={(answered) => {
                setDetail(current => current?.id === answered.id ? { ...current, ...answered } : current);
                refreshDetail(version => version + 1);
                void load(true);
              }}
              notify={setNotice}
              onBack={() => select("")}
            />
          ) : (
            <ConversationEmpty filter={filter} />
          )}
        </div>
      </div>
    </section>
  );
}
