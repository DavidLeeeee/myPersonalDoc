// Rust(Tauri) 명령 호출 래퍼. 명령 정의는 src-tauri/src/lib.rs 참고.
import { invoke } from "@tauri-apps/api/core";

export interface AppConfig {
  workspace: string | null;
  recent: string[];
}

export interface TopicInfo {
  name: string;
  docCount: number;
}

export interface DocMeta {
  /** 워크스페이스 기준 상대 경로: "Topic/2026-12/2026-12-18/제목.md" */
  path: string;
  topic: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** epoch ms */
  modified: number;
  size: number;
}

export interface WorkspaceInfo {
  root: string;
  topics: TopicInfo[];
}

export interface SearchHit {
  doc: DocMeta;
  titleMatch: boolean;
  snippet: string | null;
}

export const api = {
  getAppConfig: () => invoke<AppConfig>("get_app_config"),
  openWorkspace: (path: string) => invoke<WorkspaceInfo>("open_workspace", { path }),
  closeWorkspace: () => invoke<void>("close_workspace"),

  listTopics: () => invoke<TopicInfo[]>("list_topics"),
  createTopic: (name: string) => invoke<TopicInfo>("create_topic", { name }),
  renameTopic: (oldName: string, newName: string) =>
    invoke<TopicInfo>("rename_topic", { old: oldName, new: newName }),

  listDocuments: (topic: string) => invoke<DocMeta[]>("list_documents", { topic }),
  listAllDocuments: () => invoke<DocMeta[]>("list_all_documents"),
  createDocument: (topic: string, title: string) =>
    invoke<DocMeta>("create_document", { topic, title }),
  readDocument: (path: string) => invoke<string>("read_document", { path }),
  saveDocument: (path: string, content: string) =>
    invoke<DocMeta>("save_document", { path, content }),
  renameDocument: (path: string, title: string) =>
    invoke<DocMeta>("rename_document", { path, title }),
  deleteDocument: (path: string) => invoke<void>("delete_document", { path }),
  searchDocuments: (query: string) => invoke<SearchHit[]>("search_documents", { query }),
  /** 주제별 즐겨찾기 ([주제]/.mypersonaldoc/topic.json 의 favorites) */
  listFavorites: (topic: string) => invoke<DocMeta[]>("list_favorites", { topic }),
  setFavorite: (path: string, on: boolean) => invoke<DocMeta[]>("set_favorite", { path, on }),
};

/** invoke 오류(Rust에서 문자열로 직렬화됨)를 메시지로 변환 */
export function errMsg(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}

/** 워크스페이스 루트 + 상대 경로 → OS 절대 경로 */
export function absPath(root: string, rel: string): string {
  const win = root.includes("\\");
  const sep = win ? "\\" : "/";
  const base = root.endsWith(sep) ? root.slice(0, -1) : root;
  return base + sep + (win ? rel.replaceAll("/", "\\") : rel);
}
