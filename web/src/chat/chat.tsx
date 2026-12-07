import {Attachment} from "../attachment";
import { useCallback, useEffect, useRef, useState, type Ref } from "react";
import { createRoot } from "react-dom/client";
import { Icon } from "../ui";
import {
  defaultName,
  loadReplyFile,
  loadTurns,
  saveTurn,
  syncTurn,
  type Turn,
} from "./messages";
import "./chat.css";

const ideas = [
  ["写点东西", "给周一写封请假信，客气一点，最好它能批准。"],
  ["讲懂一个概念", "为什么坐车的时候，月亮好像一直跟着我？"],
  ["决定吃什么", "只有鸡蛋、番茄和一碗剩饭。今晚吃什么？"],
];
const title = (t: Turn) => (t.text || t.files[0]?.name || "附件").slice(0, 28);
const waiting = (t: Turn) => t.status === "sending" || t.status === "pending";

// Keep requests alive across thread switches. Changing a turn (including a
// stop click) aborts the old request before starting the next operation.
function TurnSync({ turn, update }: {
  turn: Turn;
  update: (previous: Turn, next: Turn) => void;
}) {
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const next = await syncTurn(turn, controller.signal);
        if (controller.signal.aborted) return;
        if (next.status !== turn.status || next.answer !== turn.answer || next.error !== turn.error) {
          await saveTurn(next);
          if (!controller.signal.aborted) update(turn, next);
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
        if (!turn.error) {
          update(turn, { ...turn, error: turn.stopping ? "正在重试停止请求…" : "连接暂时中断，恢复后会继续接收" });
          return;
        }
      }
      timer = window.setTimeout(poll, 1250);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [turn, update]);
  return null;
}

function Reply({ turn, textRef }: { turn: Turn; textRef?: Ref<HTMLSpanElement> }) {
  const [length, setLength] = useState(
    turn.status === "answered" ? turn.answer.length : 0,
  );
  const [thinking, setThinking] = useState("思考中");
  useEffect(() => {
    if (turn.status !== "pending" || turn.answer) return;
    const timer = setTimeout(
      () => setThinking("让我捋一捋"),
      Math.max(0, 12000 - (Date.now() - turn.created)),
    );
    return () => clearTimeout(timer);
  }, [turn.created, turn.status, turn.answer]);
  useEffect(() => {
    if (!turn.answer || turn.status !== "pending" || turn.stopping) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLength(turn.answer.length);
      return;
    }
    const end = turn.answer.length;
    const timer = setInterval(
      () =>
        setLength((n) => {
          const next = Math.min(
            end,
            n + Math.max(2, Math.ceil((end - n) / 10)),
          );
          if (next === end) clearInterval(timer);
          return next;
        }),
      25,
    );
    return () => clearInterval(timer);
  }, [turn.answer, turn.status, turn.stopping]);
  const streaming = turn.status === "pending" && !turn.stopping;
  if (turn.answer || turn.replyParts?.length)
    return (
      <div className="reply">
        <span ref={textRef}>{streaming ? turn.answer.slice(0, length).replace(/[\uD800-\uDBFF]$/, "") : turn.answer}</span>
        {turn.replyParts?.map((p,i)=>{
          if(p.type==="text") return null;
          const src=typeof p.image_url==="string"?p.image_url:p.image_url?.url || p.file?.url;
          return <Attachment key={src || i} src={src} load={loadReplyFile} image={p.type==="image_url"} name={p.filename||p.file?.filename||"附件"}/>;
        })}
        {streaming && (
          <i className="breath" />
        )}
      </div>
    );
  if (turn.stopping || turn.status === "stopped") return null;
  return (
    <div className="waiting" role="status">
      {turn.status === "sending"
        ? "发送中"
        : turn.status === "answered"
          ? "回复已结束"
          : thinking}
      <span className="dots">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}
function Chat() {
  const [turns, setTurns] = useState<Turn[]>([]),
    [loaded, setLoaded] = useState(false);
  const [thread, setThread] = useState(
    sessionStorage.getItem("closeai.thread") || "",
  );
  const [name, setName] = useState(defaultName),
    [edit, setEdit] = useState(name),
    [query, setQuery] = useState("");
  const [draft, setDraft] = useState(""),
    [files, setFiles] = useState<File[]>([]),
    [notice, setNotice] = useState("");
  const [drawer, setDrawer] = useState(false),
    [panel, setPanel] = useState<"name" | "about" | "search" | null>(null);
  const [saving, setSaving] = useState(false);
  const visibleText = useRef<HTMLSpanElement>(null),
    composer = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null),
    log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const rows = turns.filter((t) => t.thread === thread),
    last = rows.at(-1);
  const threads = [...new Set([...turns].reverse().map((t) => t.thread))].map(
    (id) => turns.find((t) => t.thread === id)!,
  );
  const busy = !!last && waiting(last);
  const update = useCallback((previous: Turn, next: Turn) =>
    setTurns((items) => items.map((row) => row === previous ? next : row)), []);

  function stop(turn: Turn) {
    const next = { ...turn, stopping: true, answer: visibleText.current?.textContent || "", error: undefined };
    update(turn, next);
    void saveTurn(next).catch(() => setNotice("本机未能保存停止状态，请保持页面打开直到停止完成。"));
  }

  useEffect(() => {
    loadTurns()
      .then((items) => {
        setTurns(items);
        setLoaded(true);
      })
      .catch(() =>
        setNotice("无法打开此浏览器的聊天存储，请允许站点存储后刷新。"),
      );
  }, []);
  useEffect(() => {
    if (follow.current && log.current)
      log.current.scrollTop = log.current.scrollHeight;
  }, [rows.length, last?.answer, last?.status, thread]);
  useEffect(() => {
    if (panel) dialog.current?.showModal();
    else dialog.current?.close();
  }, [panel]);
  useEffect(() => {
    sessionStorage.setItem("closeai.thread", thread);
  }, [thread]);
  function choose(id: string) {
    setDrawer(false);
    setPanel(null);
    setThread(id);
    setDraft("");
    setFiles([]);
    setNotice("");
    follow.current = true;
  }
  async function send(text = draft, attachments = files, newThread = false) {
    if (
      !loaded ||
      saving ||
      (!newThread && busy) ||
      (!text.trim() && !attachments.length)
    )
      return;
    const id = newThread || !thread ? crypto.randomUUID() : thread;
    const previous = newThread
      ? ""
      : rows.filter((t) => t.status === "answered" || t.status === "stopped").at(-1)?.id || "";
    const turn: Turn = {
      id: crypto.randomUUID(),
      thread: id,
      previous,
      created: Date.now(),
      nickname: name,
      text: text.trim(),
      files: attachments,
      status: "sending",
      answer: "",
    };
    setSaving(true);
    try {
      await saveTurn(turn);
      setTurns((items) => [...items, turn]);
      choose(id);
    } catch {
      setNotice("本机存储空间不足，消息尚未发送。请减少附件后重试。");
    } finally {
      setSaving(false);
    }
  }
  function openPanel(p: typeof panel) {
    setDrawer(false);
    setEdit(name);
    setQuery("");
    setPanel(p);
  }
  const form = (
    <div className="composer">
      {notice && (
        <div className="notice" role="alert">
          {notice}
        </div>
      )}
      <div className="fileList">
        {files.map((f, i) => (
          <span key={i} className="fileTag">
            {f.name}
            <button
              aria-label={"移除 " + f.name}
              onClick={() => setFiles(files.filter((_, j) => i !== j))}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <textarea
        ref={composer}
        maxLength={16000}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        aria-label="聊天消息"
        placeholder={rows.length ? "继续聊聊…" : "给 CloseAI 发消息…"}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void send();
          }
        }}
      />
      <div className="tools">
        <button
          className="attach"
          aria-label="添加图片或文件"
          onClick={() => picker.current?.click()}
        >
          <Icon name="plus" />
        </button>
        <span className="attachlabel">图片或文件</span>
        <button
          className="send"
          disabled={
            saving ||
            !loaded ||
            (busy ? last?.stopping : !draft.trim() && !files.length)
          }
          aria-label={busy ? "停止回复" : "发送"}
          onClick={() => (busy ? stop(last!) : void send())}
        >
          {busy ? "■" : "↑"}
        </button>
      </div>
    </div>
  );
  return (
    <div id="shell">
      {turns.filter(waiting).map((turn) => <TurnSync key={turn.id} turn={turn} update={update} />)}
      <aside className={"rail" + (drawer ? " open" : "")}>
        <div className="brand">
          <img className="brandMark" src="/favicon.svg?v=closeai" alt="" />
          <span className="word">CloseAI</span>
        </div>
        <button className="railact primary" onClick={() => choose("")}>
          <Icon name="plus" />
          新对话
        </button>
        <button className="railact" onClick={() => openPanel("search")}>
          <Icon name="search" />
          搜索对话
        </button>
        <div className="railscroll">
          {threads.length > 0 && (
            <>
              <h3>最近对话</h3>
              {threads.map((t) => (
                <button
                  key={t.thread}
                  className={"recent" + (thread === t.thread ? " active" : "")}
                  onClick={() => choose(t.thread)}
                >
                  <Icon name="message" />
                  <span>{title(t)}</span>
                </button>
              ))}
            </>
          )}
          <h3>试着聊聊</h3>
          {ideas.map(([k, q]) => (
            <button
              className="recent"
              key={k}
              onClick={() => {
                choose("");
                setDraft(q);
                composer.current?.focus();
              }}
            >
              <Icon name="spark" />
              <span>{k}</span>
            </button>
          ))}
        </div>
        <button className="identity" onClick={() => openPanel("name")}>
          <span className="avatar">
            <Icon name="user" />
          </span>
          <span>
            <b>{name}</b>
            <small>修改昵称</small>
          </span>
          <Icon name="chevron" />
        </button>
      </aside>
      <button
        className={"shade" + (drawer ? " open" : "")}
        aria-label="收起会话列表"
        onClick={() => setDrawer(false)}
      />
      <main className="workspace">
        <header className="top">
          <button
            className="iconBtn mobile"
            aria-label="打开会话列表"
            onClick={() => setDrawer(true)}
          >
            <Icon name="inbox" />
          </button>
          <button className="model" onClick={() => openPanel("about")}>
            CloseAI ⌄
          </button>
          <button
            className="iconBtn right"
            aria-label="新建对话"
            onClick={() => choose("")}
          >
            <Icon name="plus" />
          </button>
        </header>
        <div className="pane">
          {!rows.length ? (
            <div className="home">
              <div className="welcome">
                <div className="artBox">
                  <img src="/favicon.svg?v=closeai" alt="" />
                </div>
                <h1 className="hello">今天，聊点什么？</h1>
              </div>
              <div className="homeComposer">{form}</div>
              <div className="homeBelow">
                <div className="prompts">
                  {ideas.map(([label, q]) => (
                    <button
                      className="prompt"
                      key={label}
                      disabled={!loaded || saving}
                      onClick={() => void send(q, [], true)}
                    >
                      <Icon name="spark" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              <div
                className="dialogue"
                ref={log}
                onScroll={() => {
                  const el = log.current!;
                  follow.current =
                    el.scrollHeight - el.scrollTop - el.clientHeight < 90;
                }}
              >
                <div className="msgs">
                  {rows.map((t) => (
                    <div className="turn" key={t.id}>
                      <div className="user">
                        <small className="sender">{t.nickname}</small>
                        {t.files.map((f, i) => (
                          <Attachment name={f.name} file={f} key={i} />
                        ))}
                        {t.text && <div className="bubble">{t.text}</div>}
                      </div>
                      <div className="assistant">
                        <img className="tiny" src="/favicon.svg?v=closeai" alt="" />
                        <div>
                          <div className="who">CloseAI</div>
                          {t.error && <div className="notice">{t.error}</div>}
                          {t.status === "failed" ? (
                            <button
                              className="prompt"
                              onClick={() => {
                                setDraft(t.text);
                                setFiles(t.files);
                                composer.current?.focus();
                              }}
                            >
                              编辑后重发
                            </button>
                          ) : t.status === "expired" ? (
                            <div className="cap">这次对话已过期。</div>
                          ) : (
                            <Reply turn={t} textRef={t === last ? visibleText : undefined} />
                          )}
                          {(t.stopping || t.status === "stopped") && (
                            <div className="stopped" role="status">{t.stopping ? "正在停止…" : "已停止回复"}</div>
                          )}
                          {(t.status === "answered" || t.status === "stopped") && t.answer && (
                            <div className="replyTools">
                              <button
                                className="iconBtn"
                                aria-label="复制回复"
                                onClick={() =>
                                  navigator.clipboard
                                    .writeText(t.answer)
                                    .then(() => setNotice("回复已复制"))
                                    .catch(() =>
                                      setNotice("请选中回复文字后复制"),
                                    )
                                }
                              >
                                <Icon name="copy" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="convComposer">{form}</div>
            </>
          )}
          <footer className="pageFoot">
            对话保存在当前浏览器 ·{" "}
            <button onClick={() => openPanel("about")}>关于 CloseAI</button>
          </footer>
        </div>
      </main>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const next = [...files, ...Array.from(e.target.files || [])];
          e.target.value = "";
          if (
            next.length > 8 ||
            next.reduce((s, f) => s + f.size, 0) > 8 * 1024 * 1024
          ) {
            setNotice("每条消息可附 8 个文件，总大小最多 8 MB");
            return;
          }
          setFiles(next);
          setNotice("");
        }}
      />
      <dialog ref={dialog} onCancel={() => setPanel(null)}>
        <div className="modalRow">
          <h2>
            {panel === "name"
              ? "怎么称呼你？"
              : panel === "search"
                ? "搜索对话"
                : "关于 CloseAI"}
          </h2>
          <button
            aria-label="关闭"
            className="iconBtn"
            onClick={() => setPanel(null)}
          >
            ×
          </button>
        </div>
        {panel === "name" ? (
          <form
            className="nickForm"
            onSubmit={(e) => {
              e.preventDefault();
              if (!edit.trim()) return;
              localStorage.setItem("closeai.nickname", edit.trim());
              setName(edit.trim());
              setPanel(null);
            }}
          >
            <label htmlFor="nickname">聊天昵称</label>
            <input
              id="nickname"
              className="search"
              maxLength={24}
              value={edit}
              onChange={(e) => setEdit(e.target.value)}
              autoFocus
            />
            <p className="cap">新消息会带上这个名字，方便回复你的人认出你。</p>
            <button disabled={!edit.trim()} className="nickSave">
              保存昵称
            </button>
          </form>
        ) : panel === "search" ? (
          <>
            <input
              className="search"
              aria-label="搜索标题或消息"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
            <div className="hist">
              {threads
                .filter((s) =>
                  turns.some(
                    (t) =>
                      t.thread === s.thread &&
                      (t.text + t.answer).includes(query),
                  ),
                )
                .map((t) => (
                  <button
                    className="recent"
                    key={t.id}
                    onClick={() => choose(t.thread)}
                  >
                    {title(t)}
                  </button>
                ))}
            </div>
          </>
        ) : (
          <p>
            CloseAI
            里的消息会送到真人工作台，文字、图片和文件都可以一起聊。回来时，请用同一个浏览器继续这段对话。
          </p>
        )}
      </dialog>
    </div>
  );
}
createRoot(document.getElementById("app")!).render(<Chat />);
