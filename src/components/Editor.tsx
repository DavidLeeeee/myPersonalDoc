import { useDeferredValue, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { EditorSelection, EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap, placeholder, type KeyBinding } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, isolateHistory, redo, undo } from "@codemirror/commands";
import {
  Bold,
  Code,
  Heading2,
  Highlighter,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  SquareCode,
  Strikethrough,
  Table2,
  type LucideIcon,
} from "lucide-react";
import { isExternalUrl, renderMarkdown, resolveLink } from "../markdown";
import { highlightMarks } from "../cmHighlight";
import {
  WRAP_PAIRS,
  duplicateLines,
  handleEnter,
  handleShiftEnter,
  isListLine,
  moveLines,
  setHeading,
  shiftLines,
  toggleHighlight,
  toggleTaskAt,
  toggleTaskLines,
  type TextEdit,
} from "../editing";

export type ViewMode = "edit" | "split" | "preview";

export interface EditorHandle {
  insertText: (text: string) => void;
  focus: () => void;
}

const URL_RE = /^(https?:\/\/|mailto:)\S+$/i;

/**
 * 미리보기의 한 지점(드래그 시작/끝)을 원문 위치로 바꾼다.
 * 글자마다 붙은 data-o(원문 시작 위치)를 쓰고, 코드처럼 위치가 없는 곳이면
 * 시작은 다음 글자, 끝은 이전 글자 쪽으로 붙인다.
 */
function previewPointToSource(root: HTMLElement, node: Node, offset: number, side: "start" | "end"): number | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const span = node.parentElement?.closest<HTMLElement>("[data-o]");
    if (span && root.contains(span)) return Number(span.dataset.o) + offset;
  }
  const point = document.createRange();
  point.setStart(node, offset);
  const spans = Array.from(root.querySelectorAll<HTMLElement>("[data-o]"));
  if (side === "start") {
    const next = spans.find((sp) => point.comparePoint(sp, 0) >= 0);
    return next ? Number(next.dataset.o) : null;
  }
  const prev = spans.filter((sp) => point.comparePoint(sp, sp.childNodes.length) <= 0).pop();
  return prev ? Number(prev.dataset.o) + (prev.textContent ?? "").length : null;
}

// ───────────────────────── CodeMirror 편집 도우미 ─────────────────────────

/** TextEdit 을 편집기에 적용 (실행 취소 한 단계) */
function apply(view: EditorView, ed: TextEdit | null, userEvent = "input.format"): boolean {
  if (!ed) return false;
  const doc = view.state.doc;
  const same = doc.sliceString(ed.start, ed.end) === ed.text;
  view.dispatch({
    changes: same ? undefined : { from: ed.start, to: ed.end, insert: ed.text },
    selection: EditorSelection.single(ed.selStart, ed.selEnd),
    userEvent,
    scrollIntoView: true,
    annotations: isolateHistory.of("full"), // 한 동작 = 실행 취소 한 단계
  });
  return true;
}

/** 순수 함수(editing.ts)를 현재 문서/선택에 실행 */
function runOn(view: EditorView, fn: (v: string, s: number, e: number) => TextEdit | null): boolean {
  const { from, to } = view.state.selection.main;
  return apply(view, fn(view.state.doc.toString(), from, to));
}

function wrapSel(view: EditorView, before: string, after = before, placeholderText = "텍스트") {
  const { from, to } = view.state.selection.main;
  const sel = view.state.sliceDoc(from, to) || placeholderText;
  view.dispatch({
    changes: { from, to, insert: before + sel + after },
    selection: EditorSelection.single(from + before.length, from + before.length + sel.length),
    userEvent: "input.format",
  });
  view.focus();
}

function prefixLines(view: EditorView, prefix: string) {
  const { state } = view;
  const { from, to } = state.selection.main;
  const start = state.doc.lineAt(from).from;
  const end = state.doc.lineAt(to).to;
  const lines = state.sliceDoc(start, end).split("\n");
  const allHave = lines.every((l) => l.startsWith(prefix));
  const next = lines.map((l) => (allHave ? l.slice(prefix.length) : prefix + l)).join("\n");
  view.dispatch({
    changes: { from: start, to: end, insert: next },
    selection: EditorSelection.single(start, start + next.length),
    userEvent: "input.format",
  });
  view.focus();
}

function insertLink(view: EditorView) {
  const { from, to } = view.state.selection.main;
  const sel = view.state.sliceDoc(from, to);
  if (URL_RE.test(sel)) {
    view.dispatch({
      changes: { from, to, insert: `[링크 텍스트](${sel})` },
      selection: EditorSelection.single(from + 1, from + 7),
      userEvent: "input.format",
    });
  } else {
    const label = sel || "링크 텍스트";
    const urlStart = from + label.length + 3;
    view.dispatch({
      changes: { from, to, insert: `[${label}](https://)` },
      selection: EditorSelection.single(urlStart, urlStart + 8),
      userEvent: "input.format",
    });
  }
  view.focus();
}

function insertBlock(view: EditorView, block: string) {
  const { from, to } = view.state.selection.main;
  const needNl = from > 0 && view.state.sliceDoc(from - 1, from) !== "\n" ? "\n" : "";
  const text = `${needNl}${block}\n`;
  view.dispatch({
    changes: { from, to, insert: text },
    selection: EditorSelection.cursor(from + text.length),
    userEvent: "input.format",
  });
  view.focus();
}

/**
 * 마크다운 편집기 (CodeMirror 6) + 미리보기.
 * - 실행 취소는 CodeMirror 기록 사용 (드래그·서식 한 번 = 한 단계, 연속 입력은 묶음)
 * - 보기 모드로 바꿔도 편집 상태(실행 취소 기록 포함)를 보관했다가 다시 붙인다
 */
export function Editor({
  ref,
  docPath,
  value,
  onChange,
  mode,
  onOpenInternal,
  onOpenExternal,
  onExitEdit,
}: {
  ref?: Ref<EditorHandle>;
  docPath: string;
  value: string;
  onChange: (v: string) => void;
  mode: ViewMode;
  onOpenInternal: (path: string) => void;
  onOpenExternal: (url: string) => void;
  onExitEdit: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  /** 보기 모드로 편집기를 내릴 때 보관하는 상태 (실행 취소 기록 포함) */
  const savedState = useRef<EditorState | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const deferred = useDeferredValue(value);
  const html = useMemo(() => renderMarkdown(deferred), [deferred]);

  /** 형광펜 모드: 켜져 있으면 드래그한 곳마다 ==칠하기== (이미 칠한 곳은 지우기) */
  const [pen, setPen] = useState(false);
  const penActive = pen && mode !== "preview";
  /** 미리보기에서 칠할 때 편집기 스크롤 동기화가 미리보기를 움직이지 않도록 */
  const holdPreviewScroll = useRef(false);

  // CodeMirror 확장은 한 번만 만들고, 바뀌는 값은 ref 로 읽는다
  const live = useRef({ onChange, onExitEdit, pen, penActive, mode, setPen });
  /** 편집기가 방금 내보낸 내용들 — React 가 늦게 따라와도 이전 값으로 되돌리지 않도록 */
  const emitted = useRef<string[]>([]);
  live.current = { onChange, onExitEdit, pen, penActive, mode, setPen };

  const extensions = useMemo<Extension[]>(() => {
    const keys: KeyBinding[] = [
      { key: "Enter", run: (v) => runOn(v, handleEnter) },
      { key: "Shift-Enter", run: (v) => runOn(v, handleShiftEnter) },
      {
        key: "Tab",
        run: (v) => {
          const { from, to } = v.state.selection.main;
          const doc = v.state.doc.toString();
          if (from !== to || isListLine(doc, from)) return runOn(v, (d, s, e) => shiftLines(d, s, e, false));
          v.dispatch(v.state.replaceSelection("  "), { userEvent: "input" });
          return true;
        },
        shift: (v) => (runOn(v, (d, s, e) => shiftLines(d, s, e, true)), true),
      },
      { key: "Mod-b", run: (v) => (wrapSel(v, "**"), true) },
      { key: "Mod-i", run: (v) => (wrapSel(v, "*"), true) },
      { key: "Mod-k", run: (v) => (insertLink(v), true) },
      { key: "Mod-Enter", run: (v) => runOn(v, toggleTaskLines) },
      { key: "Mod-0", run: (v) => runOn(v, (d, s) => setHeading(d, s, 0)) },
      { key: "Mod-1", run: (v) => runOn(v, (d, s) => setHeading(d, s, 1)) },
      { key: "Mod-2", run: (v) => runOn(v, (d, s) => setHeading(d, s, 2)) },
      { key: "Mod-3", run: (v) => runOn(v, (d, s) => setHeading(d, s, 3)) },
      { key: "Mod-Shift-d", run: (v) => runOn(v, duplicateLines) },
      { key: "Mod-Shift-x", run: (v) => (wrapSel(v, "~~"), true) },
      { key: "Mod-Shift-h", run: (v) => (runOn(v, toggleHighlight), true) },
      { key: "Alt-ArrowUp", run: (v) => runOn(v, (d, s, e) => moveLines(d, s, e, -1)) },
      { key: "Alt-ArrowDown", run: (v) => runOn(v, (d, s, e) => moveLines(d, s, e, 1)) },
      {
        key: "Escape",
        run: () => {
          if (live.current.pen) live.current.setPen(false);
          else live.current.onExitEdit();
          return true;
        },
      },
    ];

    return [
      history(),
      keymap.of([...keys, ...historyKeymap, ...defaultKeymap]),
      EditorView.lineWrapping,
      EditorView.theme({
        "&": { height: "100%", backgroundColor: "var(--paper)", color: "var(--ink-2)" },
        "&.cm-focused": { outline: "none" },
        ".cm-scroller": { fontFamily: "var(--mono)", fontSize: "13.5px", lineHeight: "1.8" },
        ".cm-content": { padding: "24px 0 40vh", caretColor: "var(--accent)" },
        ".cm-line": { padding: "0 28px" },
        ".cm-placeholder": { color: "var(--faint)" },
        ".cm-hl": { backgroundColor: "var(--mark)", borderRadius: "3px" },
        ".cm-hl-marker": { color: "var(--faint)", backgroundColor: "var(--mark)" },
      }),
      EditorView.contentAttributes.of({ spellcheck: "false", autocorrect: "off", autocapitalize: "off" }),
      placeholder("마크다운으로 작성하세요…  (Esc: 보기 모드)"),
      highlightMarks,
      // 텍스트를 선택한 채로 * ` ~ ( [ " 를 누르면 선택 영역을 감싸기
      EditorView.inputHandler.of((view, from, to, text) => {
        if (from === to || !WRAP_PAIRS[text]) return false;
        wrapSel(view, text, WRAP_PAIRS[text]);
        return true;
      }),
      EditorView.domEventHandlers({
        // 텍스트를 선택한 상태에서 URL을 붙여넣으면 [선택](URL) 링크로
        paste(e, view) {
          const text = e.clipboardData?.getData("text/plain").trim() ?? "";
          const { from, to } = view.state.selection.main;
          if (from === to || !URL_RE.test(text)) return false;
          e.preventDefault();
          const sel = view.state.sliceDoc(from, to);
          view.dispatch({ changes: { from, to, insert: `[${sel}](${text})` }, userEvent: "input.paste" });
          return true;
        },
        // 형광펜: 원문에서 드래그를 끝내면 칠하기
        mouseup(_e, view) {
          if (!live.current.penActive) return false;
          // 선택이 확정된 뒤에 처리
          window.setTimeout(() => {
            const { from, to } = view.state.selection.main;
            if (from !== to) apply(view, toggleHighlight(view.state.doc.toString(), from, to), "input.highlight");
          }, 0);
          return false;
        },
        // 분할 보기: 편집기 스크롤에 맞춰 미리보기도 비율대로
        scroll(_e, view) {
          const pv = previewRef.current;
          if (!pv || live.current.mode !== "split" || holdPreviewScroll.current) return false;
          const sd = view.scrollDOM;
          const ratio = sd.scrollTop / Math.max(1, sd.scrollHeight - sd.clientHeight);
          pv.scrollTop = ratio * (pv.scrollHeight - pv.clientHeight);
          return false;
        },
      }),
      EditorView.updateListener.of((u) => {
        if (!u.docChanged) return;
        const doc = u.state.doc.toString();
        emitted.current.push(doc);
        if (emitted.current.length > 50) emitted.current.shift();
        live.current.onChange(doc);
      }),
    ];
  }, []);

  // 편집 화면이 보일 때 CodeMirror 를 붙이고, 숨길 때 상태를 보관
  const editorVisible = mode !== "preview";
  useEffect(() => {
    if (!editorVisible || !hostRef.current) return;
    const state = savedState.current ?? EditorState.create({ doc: value, extensions });
    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    // 보기 모드에 있는 동안 바뀐 내용(체크박스 등)이 있으면 맞춘다
    if (view.state.doc.toString() !== value) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
    }
    return () => {
      savedState.current = view.state;
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorVisible, extensions]);

  // 바깥에서 내용이 바뀐 경우(예: 이름 변경 시 첫 줄 제목) 편집기에도 반영
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const cur = view.state.doc.toString();
    if (cur === value || emitted.current.includes(value)) return;
    view.dispatch({ changes: { from: 0, to: cur.length, insert: value } });
  }, [value]);

  useImperativeHandle(ref, () => ({
    insertText: (text: string) => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch(view.state.replaceSelection(text), { userEvent: "input", scrollIntoView: true });
      view.focus();
    },
    focus: () => viewRef.current?.focus(),
  }));

  // 미리보기에 초점이 있어도 Ctrl+Z / Ctrl+Y 가 편집기 기록으로 동작하도록
  useEffect(() => {
    if (!editorVisible) return;
    const onKey = (e: KeyboardEvent) => {
      const view = viewRef.current;
      const t = e.target as HTMLElement | null;
      if (!view || (t && (view.dom.contains(t) || t.tagName === "INPUT" || t.tagName === "TEXTAREA"))) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        undo(view);
      } else if (k === "y" || (k === "z" && e.shiftKey)) {
        e.preventDefault();
        redo(view);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editorVisible]);

  const withView = (fn: (v: EditorView) => unknown) => () => {
    const v = viewRef.current;
    if (v) fn(v);
  };

  const tools: ({ label: string; Icon: LucideIcon; run: () => void; on?: boolean } | "|")[] = [
    { label: "제목 (Ctrl+1/2/3)", Icon: Heading2, run: withView((v) => (runOn(v, (d, s) => setHeading(d, s, 2)), v.focus())) },
    { label: "굵게 (Ctrl+B)", Icon: Bold, run: withView((v) => wrapSel(v, "**")) },
    { label: "기울임 (Ctrl+I)", Icon: Italic, run: withView((v) => wrapSel(v, "*")) },
    { label: "취소선 (Ctrl+Shift+X)", Icon: Strikethrough, run: withView((v) => wrapSel(v, "~~")) },
    {
      label: pen ? "형광펜 끄기 (Esc)" : "형광펜 — 켜고 드래그해서 칠하기, 칠한 곳을 다시 드래그하면 지우기",
      Icon: Highlighter,
      run: () => setPen((p) => !p),
      on: pen,
    },
    "|",
    { label: "목록", Icon: List, run: withView((v) => prefixLines(v, "- ")) },
    { label: "번호 목록", Icon: ListOrdered, run: withView((v) => prefixLines(v, "1. ")) },
    { label: "체크리스트 (Ctrl+Enter)", Icon: ListChecks, run: withView((v) => (runOn(v, toggleTaskLines), v.focus())) },
    { label: "인용", Icon: Quote, run: withView((v) => prefixLines(v, "> ")) },
    "|",
    { label: "링크 (Ctrl+K)", Icon: Link2, run: withView(insertLink) },
    { label: "인라인 코드", Icon: Code, run: withView((v) => wrapSel(v, "`", "`", "code")) },
    { label: "코드 블록", Icon: SquareCode, run: withView((v) => insertBlock(v, "```\n코드\n```")) },
    { label: "표", Icon: Table2, run: withView((v) => insertBlock(v, "| 항목 | 내용 |\n| --- | --- |\n|  |  |")) },
    { label: "구분선", Icon: Minus, run: withView((v) => insertBlock(v, "---")) },
  ];

  // ── 형광펜: 미리보기에서 드래그 → 원문 위치로 바꿔서 칠한다 ──────────────
  const onPreviewMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    const view = viewRef.current;
    if (!penActive || !view) return;
    const root = e.currentTarget;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    if (deferred !== value) return; // 미리보기가 최신 원문을 아직 못 따라온 순간
    const range = sel.getRangeAt(0);
    const s = previewPointToSource(root, range.startContainer, range.startOffset, "start");
    const t = previewPointToSource(root, range.endContainer, range.endOffset, "end");
    if (s === null || t === null || s >= t) return;
    const ed = toggleHighlight(view.state.doc.toString(), s, t);
    if (!ed) return;
    holdPreviewScroll.current = true;
    sel.removeAllRanges();
    view.dispatch({
      changes: { from: ed.start, to: ed.end, insert: ed.text },
      userEvent: "input.highlight",
      annotations: isolateHistory.of("full"),
    });
    window.setTimeout(() => (holdPreviewScroll.current = false), 150);
  };

  // ── 미리보기 클릭: 링크 열기 / 체크박스 토글 ──────────────
  const onPreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (penActive) {
      e.preventDefault(); // 형광펜 중에는 링크·체크박스가 눌리지 않게
      return;
    }

    if (target instanceof HTMLInputElement && target.type === "checkbox") {
      e.preventDefault();
      const boxes = Array.from(e.currentTarget.querySelectorAll('input[type="checkbox"]'));
      const next = toggleTaskAt(value, boxes.indexOf(target));
      if (next === null) return;
      const view = viewRef.current;
      if (view) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next }, userEvent: "input.task" });
      else onChange(next);
      return;
    }

    const a = target.closest("a");
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute("href") ?? "";
    if (!href) return;
    if (href.startsWith("#")) {
      document.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView();
    } else if (isExternalUrl(href)) {
      onOpenExternal(href);
    } else if (/^www\./i.test(href)) {
      onOpenExternal(`https://${href}`);
    } else {
      onOpenInternal(resolveLink(docPath, href));
    }
  };

  return (
    <div className={`editor mode-${mode} ${penActive ? "pen-on" : ""}`}>
      {editorVisible && (
        <div className="editor-pane">
          <div className="toolbar" role="toolbar" aria-label="서식">
            {tools.map((t, i) =>
              t === "|" ? (
                <span key={i} className="sep" />
              ) : (
                <button
                  key={t.label}
                  className={`tool ${t.on ? "on" : ""}`}
                  title={t.label}
                  aria-label={t.label}
                  aria-pressed={t.on}
                  onMouseDown={(e) => e.preventDefault()} // 편집기 선택이 풀리지 않게
                  onClick={t.run}
                >
                  <t.Icon size={16} strokeWidth={1.9} />
                </button>
              ),
            )}
            {pen && <span className="pen-hint">형광펜 · 드래그해서 칠하기 · Esc로 끄기</span>}
          </div>
          <div className="source" ref={hostRef} />
        </div>
      )}
      {mode !== "edit" && (
        <div className="preview-pane" ref={previewRef}>
          <article
            className="markdown-body"
            onClick={onPreviewClick}
            onMouseUp={onPreviewMouseUp}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
      )}
    </div>
  );
}
