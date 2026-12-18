import { useCallback, useEffect, useRef, useState } from "react";
import { open as openDialog, ask } from "@tauri-apps/plugin-dialog";
import {
  ChevronRight,
  Columns2,
  Eye,
  FolderOpen,
  Keyboard,
  Link2,
  PanelLeftOpen,
  PenLine,
  PencilLine,
  Star,
  Trash2,
} from "lucide-react";
import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";

import { absPath, api, errMsg, type AppConfig, type DocMeta, type TopicInfo } from "./api";
import { docLinkMarkdown } from "./markdown";
import { Sidebar } from "./components/Sidebar";
import { DocList } from "./components/DocList";
import { Editor, type EditorHandle, type ViewMode } from "./components/Editor";
import { PromptDialog, type PromptRequest } from "./components/PromptDialog";
import { DocFinder } from "./components/DocFinder";
import { WelcomeScreen } from "./components/WelcomeScreen";
import { Resizer } from "./components/Resizer";
import { dayLabel } from "./components/DocList";
import { Menu } from "./components/Menu";
import { UpdateBanner } from "./components/UpdateBanner";
import { HelpDialog } from "./components/HelpDialog";

type SaveState = "saved" | "dirty" | "saving" | "error";

const AUTOSAVE_MS = 800;
const EXPLORER_DEFAULT = 280;
const EXPLORER_MIN = 200;
const EXPLORER_MAX = 560;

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
  // 기존 문서는 "보기"로 열고, 편집 버튼을 누르면 "분할"로 들어간다
  const [mode, setMode] = useState<ViewMode>("preview");
  const [explorerOpen, setExplorerOpen] = useState(store.get("explorerOpen") !== "0");
  const [favorites, setFavorites] = useState<DocMeta[]>([]);
  /** 접어 둔 묶음 (즐겨찾기 바, 주제별 월). 워크스페이스마다 기억 */
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [explorerW, setExplorerW] = useState(() => {
    const n = Number(store.get("explorerWidth"));
    return n >= EXPLORER_MIN && n <= EXPLORER_MAX ? n : EXPLORER_DEFAULT;
  });
  const [prompt, setPrompt] = useState<PromptRequest | null>(null);
  const [finder, setFinder] = useState<"search" | "link" | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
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

  /** 현재 주제의 즐겨찾기 */
  const refreshFavorites = useCallback(async () => {
    if (!topic) return setFavorites([]);
    try {
      setFavorites(await api.listFavorites(topic));
    } catch (e) {
      showToast(errMsg(e));
    }
  }, [topic, showToast]);

  useEffect(() => {
    if (root) void refreshFavorites();
  }, [root, refreshFavorites]);

  const toggleGroup = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      if (root) store.set(`collapsed:${root}`, JSON.stringify([...next]));
      return next;
    });
  };

  const isFavorite = !!doc && favorites.some((f) => f.path === doc.path);

  const toggleFavorite = async () => {
    if (!doc) return;
    try {
      const list = await api.setFavorite(doc.path, !isFavorite);
      if (doc.topic === topic) setFavorites(list);
    } catch (e) {
      showToast(errMsg(e));
    }
  };

  useEffect(() => {
    if (root && topic) store.set(`lastTopic:${root}`, topic);
  }, [root, topic]);

  useEffect(() => store.set("explorerOpen", explorerOpen ? "1" : "0"), [explorerOpen]);
  useEffect(() => store.set("explorerWidth", String(explorerW)), [explorerW]);

  /** 주제 클릭: 탐색 탭이 닫혀 있으면 자동으로 다시 연다 */
  const selectTopic = (name: string) => {
    setTopic(name);
    setExplorerOpen(true);
  };

  const startEdit = () => {
    setMode("split");
    window.setTimeout(() => editorRef.current?.focus(), 30);
  };
  const finishEdit = () => {
    void flush();
    setMode("preview");
  };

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
        try {
          setCollapsed(new Set(JSON.parse(store.get(`collapsed:${info.root}`) ?? "[]")));
        } catch {
          setCollapsed(new Set());
        }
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
    setFavorites([]);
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
    async (meta: DocMeta, opts?: { edit?: boolean }) => {
      if (!(await flush())) return; // 저장 실패 시 현재 문서 유지 (내용 유실 방지)
      try {
        const text = await api.readDocument(meta.path);
        savedRef.current = text;
        setContent(text);
        setDoc(meta);
        setSaveState("saved");
        setTopic(meta.topic);
        setMode(opts?.edit ? "split" : "preview");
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
        await Promise.all([refreshTopics(), refreshFavorites()]);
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
        await openDoc(meta, { edit: true }); // 새 문서는 바로 편집(분할)으로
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
        await Promise.all([refreshDocs(), refreshFavorites()]);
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
      await Promise.all([refreshDocs(), refreshTopics(), refreshFavorites()]);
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
    } else if (k === "e" && docRef.current) {
      e.preventDefault();
      if (mode === "preview") startEdit();
      else finishEdit();
    } else if (e.key === "\\") {
      e.preventDefault();
      setExplorerOpen((o) => !o);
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
        <UpdateBanner beforeInstall={flush} />
        {toast && <div className="toast">{toast}</div>}
      </>
    );
  }

  const saveLabel = { saved: "저장됨", dirty: "편집 중", saving: "저장 중", error: "저장 안 됨" }[saveState];

  const reopenBtn = !explorerOpen && (
    <button className="icon-btn" onClick={() => setExplorerOpen(true)} title="탐색 탭 열기 (Ctrl+\)" aria-label="탐색 탭 열기">
      <PanelLeftOpen size={16} />
    </button>
  );

  const editing = mode !== "preview";

  return (
    <div
      className={`app ${explorerOpen ? "" : "explorer-closed"}`}
      style={{ "--explorer-w": `${explorerW}px` } as React.CSSProperties}
    >
      <Sidebar
        root={root}
        topics={topics}
        selected={topic}
        onSelect={selectTopic}
        onCreate={createTopic}
        onRename={renameTopic}
        onSearch={() => setFinder("search")}
        onChangeFolder={chooseFolder}
        onCloseFolder={closeWorkspace}
      />
      {explorerOpen && (
        <DocList
          topic={topic}
          docs={docs}
          favorites={favorites}
          collapsed={collapsed}
          onToggleGroup={toggleGroup}
          current={doc?.path ?? null}
          onOpen={openDoc}
          onCreate={createDoc}
          onCollapse={() => setExplorerOpen(false)}
        >
          <Resizer
            width={explorerW}
            min={EXPLORER_MIN}
            max={EXPLORER_MAX}
            defaultWidth={EXPLORER_DEFAULT}
            onChange={setExplorerW}
            label="탐색 탭 너비"
          />
        </DocList>
      )}

      <main className="main">
        {doc ? (
          <>
            <header className="doc-head">
              {reopenBtn}
              <div className="doc-head-title">
                <nav className="crumbs" aria-label="문서 위치">
                  <button className="crumb" onClick={() => selectTopic(doc.topic)}>
                    {doc.topic}
                  </button>
                  <ChevronRight size={13} />
                  <span>{dayLabel(doc.date)}</span>
                </nav>
                <div className="title-row">
                  <h1 onDoubleClick={renameDoc} title="더블클릭하면 제목 변경">
                    {doc.title}
                  </h1>
                  <button
                    className={`icon-btn sm star-btn ${isFavorite ? "on" : ""}`}
                    onClick={toggleFavorite}
                    title={isFavorite ? "즐겨찾기 해제" : "즐겨찾기에 고정"}
                    aria-label={isFavorite ? "즐겨찾기 해제" : "즐겨찾기에 고정"}
                    aria-pressed={isFavorite}
                  >
                    <Star size={16} fill={isFavorite ? "currentColor" : "none"} />
                  </button>
                </div>
              </div>
              <div className="doc-head-actions">
                <span className={`save-state ${saveState}`} role="status">
                  <span className="dot" />
                  {saveLabel}
                </span>
                <div
                  className={`mode-toggle ${editing ? "is-edit" : ""}`}
                  role="radiogroup"
                  aria-label="보기 / 편집 (Ctrl+E)"
                  title="보기 / 편집 전환 (Ctrl+E)"
                >
                  <span className="thumb" aria-hidden />
                  <button role="radio" aria-checked={!editing} onClick={() => editing && finishEdit()}>
                    <Eye size={15} />
                    보기
                  </button>
                  <button role="radio" aria-checked={editing} onClick={() => !editing && startEdit()}>
                    <PenLine size={15} />
                    편집
                  </button>
                </div>
                {editing && (
                  <button
                    className={`icon-btn ${mode === "split" ? "pressed" : ""}`}
                    onClick={() => setMode(mode === "split" ? "edit" : "split")}
                    title={mode === "split" ? "미리보기 숨기기" : "미리보기 나란히 보기"}
                    aria-label="미리보기 나란히 보기"
                    aria-pressed={mode === "split"}
                  >
                    <Columns2 size={16} />
                  </button>
                )}
                <Menu
                  title="더보기"
                  items={[
                    { label: "문서 링크 넣기", icon: <Link2 size={15} />, onClick: () => setFinder("link") },
                    {
                      label: isFavorite ? "즐겨찾기 해제" : "즐겨찾기에 고정",
                      icon: <Star size={15} />,
                      onClick: toggleFavorite,
                    },
                    { label: "이름 바꾸기", icon: <PencilLine size={15} />, onClick: renameDoc },
                    { label: "폴더에서 보기", icon: <FolderOpen size={15} />, onClick: revealDoc },
                    "separator",
                    { label: "단축키", icon: <Keyboard size={15} />, onClick: () => setHelpOpen(true) },
                    "separator",
                    { label: "삭제", icon: <Trash2 size={15} />, onClick: deleteDoc, danger: true },
                  ]}
                />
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
              onExitEdit={finishEdit}
            />
          </>
        ) : (
          <>
            {reopenBtn && <header className="doc-head bare">{reopenBtn}</header>}
            <div className="main-empty">
              <p className="main-empty-title">문서를 고르거나 새로 만드세요</p>
              <ul className="shortcut-list">
                <li><kbd>Ctrl N</kbd> 새 문서</li>
                <li><kbd>Ctrl P</kbd> 검색</li>
                <li><kbd>Ctrl E</kbd> 보기 / 편집</li>
              </ul>
              <button className="text-btn" onClick={() => setHelpOpen(true)}>
                단축키 전체 보기
              </button>
            </div>
          </>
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
              window.setTimeout(() => editorRef.current?.insertText(docLinkMarkdown(doc.path, target)), 30);
            }
          }}
        />
      )}
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
      <UpdateBanner beforeInstall={flush} />
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
