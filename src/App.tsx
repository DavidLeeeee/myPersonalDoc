import { useCallback, useEffect, useRef, useState } from "react";
import { open as openDialog, ask } from "@tauri-apps/plugin-dialog";
import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";

import { absPath, api, errMsg, type AppConfig, type DocMeta, type TopicInfo } from "./api";
import { docLinkMarkdown } from "./markdown";
import { Sidebar } from "./components/Sidebar";
import { DocList } from "./components/DocList";
import { Editor, type EditorHandle, type ViewMode } from "./components/Editor";
import { PromptDialog, type PromptRequest } from "./components/PromptDialog";
import { DocFinder } from "./components/DocFinder";
import { WelcomeScreen } from "./components/WelcomeScreen";

type SaveState = "saved" | "dirty" | "saving" | "error";

const AUTOSAVE_MS = 800;

// localStorage는 UI 편의(마지막 주제, 보기 모드)에만 사용. 실패해도 무시.
const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, v: string) {
    try {
      localStorage.setItem(key, v);
    } catch {
      /* noop */
    }
  },
};

export default function App() {
  const [booting, setBooting] = useState(true);
  const [config, setConfig] = useState<AppConfig>({ workspace: null, recent: [] });
  const [root, setRoot] = useState<string | null>(null);
  const [topics, setTopics] = useState<TopicInfo[]>([]);
  const [topic, setTopic] = useState<string | null>(null);
  const [docs, setDocs] = useState<DocMeta[]>([]);
  const [doc, setDoc] = useState<DocMeta | null>(null);
  const [content, setContent] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [mode, setMode] = useState<ViewMode>((store.get("viewMode") as ViewMode) || "split");
  const [prompt, setPrompt] = useState<PromptRequest | null>(null);
  const [finder, setFinder] = useState<"search" | "link" | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const editorRef = useRef<EditorHandle>(null);
  // 비동기 저장 로직에서 최신 값을 읽기 위한 ref
  const docRef = useRef<DocMeta | null>(null);
  const contentRef = useRef("");
  const savedRef = useRef("");
  const saveChain = useRef<Promise<boolean>>(Promise.resolve(true));
  docRef.current = doc;
  contentRef.current = content;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 3500);
  }, []);

  // ── 저장 ─────────────────────────────────────────
  const doSave = useCallback(async (): Promise<boolean> => {
    const d = docRef.current;
    const c = contentRef.current;
    if (!d || c === savedRef.current) return true;
    setSaveState("saving");
    try {
      const meta = await api.saveDocument(d.path, c);
      savedRef.current = c;
      setSaveState(contentRef.current === c ? "saved" : "dirty");
      setDocs((ds) => ds.map((x) => (x.path === meta.path ? meta : x)));
      return true;
    } catch (e) {
      setSaveState("error");
      showToast(`저장 실패: ${errMsg(e)}`);
      return false;
    }
  }, [showToast]);

  /** 저장 요청을 순서대로 실행 (동시 저장 방지) */
  const flush = useCallback(() => {
    saveChain.current = saveChain.current.then(doSave, doSave);
    return saveChain.current;
  }, [doSave]);

  // 자동 저장 (입력 후 잠시 멈추면 저장)
  useEffect(() => {
    if (!doc || content === savedRef.current) return;
    setSaveState("dirty");
    const t = window.setTimeout(flush, AUTOSAVE_MS);
    return () => window.clearTimeout(t);
  }, [content, doc, flush]);

  // 창을 닫거나 새로고침할 때 마지막 저장 시도
  useEffect(() => {
    const h = () => void flush();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [flush]);

  // ── 목록 갱신 ─────────────────────────────────────
  const refreshTopics = useCallback(async () => {
    try {
      setTopics(await api.listTopics());
    } catch (e) {
      showToast(errMsg(e));
    }
  }, [showToast]);

  const refreshDocs = useCallback(async () => {
    if (!topic) return setDocs([]);
    try {
      setDocs(await api.listDocuments(topic));
    } catch (e) {
      showToast(errMsg(e));
    }
  }, [topic, showToast]);

  useEffect(() => {
    if (root) void refreshDocs();
  }, [root, refreshDocs]);

  useEffect(() => {
    if (root && topic) store.set(`lastTopic:${root}`, topic);
  }, [root, topic]);

  useEffect(() => store.set("viewMode", mode), [mode]);

  // ── 워크스페이스 ───────────────────────────────────
  const clearDoc = () => {
    savedRef.current = "";
    setDoc(null);
    setContent("");
    setSaveState("saved");
  };

  const openWorkspace = useCallback(
    async (path: string) => {
      await flush();
      try {
        const info = await api.openWorkspace(path);
        clearDoc();
        setRoot(info.root);
        setTopics(info.topics);
        const last = store.get(`lastTopic:${info.root}`);
        const keep = info.topics.find((t) => t.name === last) ?? info.topics[0];
        setTopic(keep ? keep.name : null);
      } catch (e) {
        showToast(`폴더를 열 수 없습니다: ${errMsg(e)}`);
      }
      setConfig(await api.getAppConfig().catch(() => config));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flush, showToast],
  );

  const chooseFolder = async () => {
    const picked = await openDialog({ directory: true, multiple: false, title: "문서 폴더 선택" });
    if (typeof picked === "string") await openWorkspace(picked);
  };

  const closeWorkspace = async () => {
    await flush();
    await api.closeWorkspace();
    clearDoc();
    setRoot(null);
    setTopics([]);
    setTopic(null);
    setConfig(await api.getAppConfig());
  };

  // 앱 시작: 마지막 워크스페이스 자동으로 열기
  useEffect(() => {
    (async () => {
      try {
        const cfg = await api.getAppConfig();
        setConfig(cfg);
        if (cfg.workspace) await openWorkspace(cfg.workspace);
      } catch (e) {
        showToast(errMsg(e));
      } finally {
        setBooting(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 문서 열기/생성/변경 ─────────────────────────────
  const openDoc = useCallback(
    async (meta: DocMeta) => {
      if (!(await flush())) return; // 저장 실패 시 현재 문서 유지 (내용 유실 방지)
      try {
        const text = await api.readDocument(meta.path);
        savedRef.current = text;
        setContent(text);
        setDoc(meta);
        setSaveState("saved");
        setTopic(meta.topic);
      } catch (e) {
        showToast(errMsg(e));
      }
    },
    [flush, showToast],
  );

  /** 미리보기에서 내부 링크를 눌렀을 때 */
  const openByPath = async (path: string) => {
    try {
      const all = await api.listAllDocuments();
      const target = all.find((d) => d.path === path);
      if (target) await openDoc(target);
      else showToast(`문서를 찾을 수 없습니다: ${path}`);
    } catch (e) {
      showToast(errMsg(e));
    }
  };

  const createTopic = () =>
    setPrompt({
      title: "새 주제",
      label: "주제(대분류) 이름 — 폴더 이름으로 사용됩니다.",
      placeholder: "예: 업무, 공부, 일기",
      confirmText: "만들기",
      onSubmit: async (name) => {
        const t = await api.createTopic(name);
        await refreshTopics();
        setTopic(t.name);
      },
    });

  const renameTopic = (oldName: string) =>
    setPrompt({
      title: "주제 이름 변경",
      initial: oldName,
      confirmText: "변경",
      onSubmit: async (name) => {
        await flush();
        const t = await api.renameTopic(oldName, name);
        // 열려 있던 문서의 경로도 함께 갱신
        const d = docRef.current;
        if (d && d.topic === oldName) {
          setDoc({ ...d, topic: t.name, path: t.name + d.path.slice(oldName.length) });
        }
        if (topic === oldName) setTopic(t.name);
        await refreshTopics();
      },
    });

  const createDoc = () => {
    if (!topic) return showToast("먼저 주제를 선택하세요");
    setPrompt({
      title: "새 문서",
      label: `「${topic}」 / 오늘 날짜 폴더에 저장됩니다.`,
      placeholder: "문서 제목",
      confirmText: "만들기",
      onSubmit: async (title) => {
        const meta = await api.createDocument(topic, title);
        await Promise.all([refreshDocs(), refreshTopics()]);
        await openDoc(meta);
        if (mode === "preview") setMode("split");
        window.setTimeout(() => editorRef.current?.focus(), 50);
      },
    });
  };

  const renameDoc = () => {
    if (!doc) return;
    const old = doc;
    setPrompt({
      title: "문서 제목 변경",
      initial: old.title,
      confirmText: "변경",
      onSubmit: async (title) => {
        if (!(await flush())) throw new Error("저장되지 않은 내용이 있어 이름을 바꿀 수 없습니다");
        const meta = await api.renameDocument(old.path, title);
        setDoc(meta);
        // 첫 줄 제목(# 이전제목)도 같이 바꿔 준다
        const heading = `# ${old.title}\n`;
        if (contentRef.current.startsWith(heading)) {
          setContent(`# ${meta.title}\n` + contentRef.current.slice(heading.length));
        }
        await refreshDocs();
      },
    });
  };

  const deleteDoc = async () => {
    if (!doc) return;
    const yes = await ask(`「${doc.title}」 문서를 삭제할까요?\n(.mypersonaldoc/trash 폴더로 이동됩니다)`, {
      title: "문서 삭제",
      kind: "warning",
      okLabel: "삭제",
      cancelLabel: "취소",
    });
    if (!yes) return;
    try {
      await api.deleteDocument(doc.path);
      clearDoc();
      await Promise.all([refreshDocs(), refreshTopics()]);
    } catch (e) {
      showToast(errMsg(e));
    }
  };

  const revealDoc = async () => {
    if (!doc || !root) return;
    try {
      await revealItemInDir(absPath(root, doc.path));
    } catch (e) {
      showToast(errMsg(e));
    }
  };

  const openExternal = async (url: string) => {
    try {
      await openUrl(url);
    } catch (e) {
      showToast(`링크를 열 수 없습니다: ${errMsg(e)}`);
    }
  };

  // ── 전역 단축키 ───────────────────────────────────
  const keysRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keysRef.current = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod || !root) return;
    const k = e.key.toLowerCase();
    if (k === "s") {
      e.preventDefault();
      void flush();
    } else if (k === "p" || (e.shiftKey && k === "f")) {
      e.preventDefault();
      setFinder("search");
    } else if (k === "n") {
      e.preventDefault();
      createDoc();
    } else if (k === "e") {
      e.preventDefault();
      setMode((m) => (m === "edit" ? "split" : m === "split" ? "preview" : "edit"));
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keysRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // ── 렌더링 ───────────────────────────────────────
  if (booting) return <div className="boot muted">불러오는 중…</div>;

  if (!root) {
    return (
      <>
        <WelcomeScreen recent={config.recent} onChoose={chooseFolder} onOpenRecent={openWorkspace} />
        {toast && <div className="toast">{toast}</div>}
      </>
    );
  }

  const saveLabel = { saved: "저장됨", dirty: "수정됨", saving: "저장 중…", error: "저장 실패" }[saveState];

  return (
    <div className="app">
      <Sidebar
        root={root}
        topics={topics}
        selected={topic}
        onSelect={setTopic}
        onCreate={createTopic}
        onRename={renameTopic}
        onSearch={() => setFinder("search")}
        onChangeFolder={chooseFolder}
        onCloseFolder={closeWorkspace}
      />
      <DocList topic={topic} docs={docs} current={doc?.path ?? null} onOpen={openDoc} onCreate={createDoc} />

      <main className="main">
        {doc ? (
          <>
            <header className="doc-head">
              <div className="doc-head-title">
                <h1 onDoubleClick={renameDoc} title="더블클릭하면 제목 변경">
                  {doc.title}
                </h1>
                <span className="doc-path muted" title={doc.path}>
                  {doc.topic} · {doc.date}
                </span>
              </div>
              <div className="doc-head-actions">
                <span className={`save-state ${saveState}`}>{saveLabel}</span>
                <div className="segmented" title="보기 전환 (Ctrl+E)">
                  {(["edit", "split", "preview"] as ViewMode[]).map((m) => (
                    <button key={m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>
                      {{ edit: "편집", split: "분할", preview: "보기" }[m]}
                    </button>
                  ))}
                </div>
                <button className="ghost small" onClick={() => setFinder("link")} title="다른 문서로 가는 링크 삽입">
                  문서 링크
                </button>
                <button className="ghost small" onClick={renameDoc}>
                  이름 변경
                </button>
                <button className="ghost small" onClick={revealDoc}>
                  폴더에서 보기
                </button>
                <button className="ghost small danger" onClick={deleteDoc}>
                  삭제
                </button>
              </div>
            </header>
            <Editor
              key={doc.path}
              ref={editorRef}
              docPath={doc.path}
              value={content}
              onChange={setContent}
              mode={mode}
              onOpenInternal={openByPath}
              onOpenExternal={openExternal}
            />
          </>
        ) : (
          <div className="main-empty muted">
            <p>문서를 선택하거나 새로 만드세요.</p>
            <p className="shortcuts">
              <kbd>Ctrl+N</kbd> 새 문서 · <kbd>Ctrl+P</kbd> 검색 · <kbd>Ctrl+S</kbd> 저장 · <kbd>Ctrl+E</kbd> 보기 전환
            </p>
          </div>
        )}
      </main>

      {prompt && <PromptDialog req={prompt} onClose={() => setPrompt(null)} />}
      {finder && (
        <DocFinder
          mode={finder}
          excludePath={finder === "link" ? doc?.path : undefined}
          onClose={() => {
            setFinder(null);
            if (finder === "link") window.setTimeout(() => editorRef.current?.focus(), 0);
          }}
          onPick={(target) => {
            if (finder === "search") void openDoc(target);
            else if (doc) {
              if (mode === "preview") setMode("split");
              window.setTimeout(() => editorRef.current?.insertText(docLinkMarkdown(doc.path, target)), 0);
            }
          }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
