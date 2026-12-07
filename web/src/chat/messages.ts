import type { Part } from "../types";
import { encodeFile } from "../attachment";
export type Turn = {
  replyParts?: Part[];
  id: string;
  thread: string;
  previous: string;
  created: number;
  nickname: string;
  text: string;
  files: File[];
  status: "sending" | "pending" | "answered" | "stopped" | "failed" | "expired";
  answer: string;
  stopping?: boolean;
  error?: string;
};

const db = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open("closeai-chat", 1);
  request.onupgradeneeded = () =>
    request.result.createObjectStore("messages", { keyPath: "id" });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export async function loadTurns(): Promise<Turn[]> {
  const store = (await db).transaction("messages").objectStore("messages");
  return new Promise((resolve, reject) => {
    const query = store.getAll();
    query.onsuccess = () =>
      resolve((query.result as Turn[]).sort((a, b) => a.created - b.created));
    query.onerror = () => reject(query.error);
  });
}
export async function saveTurn(turn: Turn) {
  const tx = (await db).transaction("messages", "readwrite");
  tx.objectStore("messages").put(turn);
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

function browserSetting(key: string, initial: () => string): string {
  const saved = localStorage.getItem(key);
  if (saved) return saved;
  const value = initial();
  localStorage.setItem(key, value);
  return value;
}

const visitor = browserSetting("closeai.visitor", () => crypto.randomUUID());
export const defaultName = browserSetting(
  "closeai.nickname",
  () => "访客 " + visitor.slice(0, 6).toUpperCase(),
);
export async function loadReplyFile(path: string) {
  if (!path.startsWith("/chat/api/messages/")) throw new Error("附件地址无效");
  const response = await fetch(path, {
    headers: { Authorization: "Bearer " + visitor },
    redirect: "error",
  });
  if (!response.ok) throw new Error("无法读取附件");
  return response.blob();
}

export async function syncTurn(turn: Turn, signal: AbortSignal): Promise<Turn> {
  const uploading = turn.status === "sending";
  const headers = {
    Authorization: "Bearer " + visitor,
    "Content-Type": "application/json",
  };
  const body = uploading
    ? JSON.stringify({
        nickname: turn.nickname,
        text: turn.text,
        previous: turn.previous,
        files: await Promise.all(turn.files.map(encodeFile)),
      })
    : turn.stopping
      ? JSON.stringify({ visible_chars: Array.from(turn.answer).length })
      : undefined;
  const response = await fetch("/chat/api/messages/" + turn.id, {
    method: uploading ? "POST" : turn.stopping ? "PATCH" : "GET",
    signal,
    headers,
    body,
    cache: "no-store",
  });
  if (!response.ok) {
    if (response.status >= 500 || response.status === 429)
      throw new Error("连接暂时中断，正在重试…");
    if (turn.stopping && !uploading)
      throw new Error("停止请求尚未确认，正在重试…");
    return {
      ...turn,
      stopping: false,
      status: "failed",
      error:
        response.status === 413
          ? "附件过大，请减小文件后重发"
          : (await response.json().catch(() => null))?.error?.message ||
            "消息未能送达",
    };
  }
  if (uploading) return { ...turn, status: "pending", error: undefined };
  const { status, answer, reply_parts } = await response.json();
  return {
    ...turn,
    status,
    stopping: false,
    replyParts: reply_parts,
    answer: answer || "",
    error: undefined,
  };
}
