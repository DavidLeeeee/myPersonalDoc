import { useDeferredValue, useImperativeHandle, useMemo, useRef, type Ref } from "react";
import {
  Bold,
  Code,
  Heading2,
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
import {
  WRAP_PAIRS,
  duplicateLines,
  handleEnter,
  handleShiftEnter,
  isListLine,
  moveLines,
  setHeading,
  shiftLines,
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
 * 마크다운 편집기 (textarea) + 미리보기.
 * 모든 수정은 document.execCommand("insertText")로 넣어서 Ctrl+Z(실행 취소)가 유지된다.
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
  const taRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const deferred = useDeferredValue(value);
  const html = useMemo(() => renderMarkdown(deferred), [deferred]);

  // ── 텍스트 조작 도우미 ──────────────────────────────
  const replaceRange = (start: number, end: number, text: string, selStart?: number, selEnd?: number) => {
    const ta = taRef.current;
    if (!ta) return;
    ta.focus();
    ta.setSelectionRange(start, end);
    const ok = text.length > 0 && document.execCommand("insertText", false, text);
    if (!ok) {
      if (start === end && !text) return;
      ta.setRangeText(text, start, end, "end");
      onChange(ta.value);
    }
    if (selStart !== undefined) ta.setSelectionRange(selStart, selEnd ?? selStart);
  };

  const applyEdit = (ed: TextEdit | null): boolean => {
    if (!ed) return false;
    const ta = taRef.current;
    if (!ta) return false;
    // 바뀌는 부분이 같으면 커서만 이동
    if (ta.value.slice(ed.start, ed.end) === ed.text) ta.setSelectionRange(ed.selStart, ed.selEnd);
    else replaceRange(ed.start, ed.end, ed.text, ed.selStart, ed.selEnd);
    return true;
  };

  const insertText = (text: string) => {
    const ta = taRef.current;
    if (!ta) return;
    replaceRange(ta.selectionStart, ta.selectionEnd, text);
  };

  useImperativeHandle(ref, () => ({ insertText, focus: () => taRef.current?.focus() }));

  const wrap = (before: string, after = before, placeholder = "텍스트") => {
    const ta = taRef.current;
    if (!ta) return;
    const { selectionStart: s, selectionEnd: e } = ta;
    const sel = ta.value.slice(s, e) || placeholder;
    replaceRange(s, e, before + sel + after, s + before.length, s + before.length + sel.length);
  };

  const prefixLines = (prefix: string) => {
    const ta = taRef.current;
    if (!ta) return;
    const v = ta.value;
    const start = v.lastIndexOf("\n", ta.selectionStart - 1) + 1;
    let end = v.indexOf("\n", ta.selectionEnd);
    if (end === -1) end = v.length;
    const lines = v.slice(start, end).split("\n");
    const allHave = lines.every((l) => l.startsWith(prefix));
    const next = lines.map((l) => (allHave ? l.slice(prefix.length) : prefix + l)).join("\n");
    replaceRange(start, end, next, start, start + next.length);
  };

  const insertLink = () => {
    const ta = taRef.current;
    if (!ta) return;
    const { selectionStart: s, selectionEnd: e } = ta;
    const sel = ta.value.slice(s, e);
    if (URL_RE.test(sel)) {
      replaceRange(s, e, `[링크 텍스트](${sel})`, s + 1, s + 7);
    } else {
      const label = sel || "링크 텍스트";
      const text = `[${label}](https://)`;
      const urlStart = s + label.length + 3;
      replaceRange(s, e, text, urlStart, urlStart + 8);
    }
  };

  const insertBlock = (block: string) => {
    const ta = taRef.current;
    if (!ta) return;
    const s = ta.selectionStart;
    const needNl = s > 0 && ta.value[s - 1] !== "\n" ? "\n" : "";
    replaceRange(s, ta.selectionEnd, `${needNl}${block}\n`);
  };

  const run = (fn: (v: string, s: number, e: number) => TextEdit | null) => {
    const ta = taRef.current;
    if (!ta) return;
    applyEdit(fn(ta.value, ta.selectionStart, ta.selectionEnd));
  };

  const tools: ({ label: string; Icon: LucideIcon; run: () => void } | "|")[] = [
    { label: "제목 (Ctrl+1/2/3)", Icon: Heading2, run: () => run((v, s) => setHeading(v, s, 2)) },
    { label: "굵게 (Ctrl+B)", Icon: Bold, run: () => wrap("**") },
    { label: "기울임 (Ctrl+I)", Icon: Italic, run: () => wrap("*") },
    { label: "취소선 (Ctrl+Shift+X)", Icon: Strikethrough, run: () => wrap("~~") },
    "|",
    { label: "목록", Icon: List, run: () => prefixLines("- ") },
    { label: "번호 목록", Icon: ListOrdered, run: () => prefixLines("1. ") },
    { label: "체크리스트 (Ctrl+Enter)", Icon: ListChecks, run: () => run(toggleTaskLines) },
    { label: "인용", Icon: Quote, run: () => prefixLines("> ") },
    "|",
    { label: "링크 (Ctrl+K)", Icon: Link2, run: insertLink },
    { label: "인라인 코드", Icon: Code, run: () => wrap("`", "`", "code") },
    { label: "코드 블록", Icon: SquareCode, run: () => insertBlock("```\n코드\n```") },
    { label: "표", Icon: Table2, run: () => insertBlock("| 항목 | 내용 |\n| --- | --- |\n|  |  |") },
    { label: "구분선", Icon: Minus, run: () => insertBlock("---") },
  ];

  // ── 키보드 ──────────────────────────────
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return; // 한글 조합 중에는 건드리지 않음
    const ta = e.currentTarget;
    const { selectionStart: s, selectionEnd: end, value: v } = ta;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const stop = () => e.preventDefault();

    // Ctrl 조합
    if (mod && !e.altKey) {
      if (!e.shiftKey) {
        if (k === "b") return stop(), wrap("**");
        if (k === "i") return stop(), wrap("*");
        if (k === "k") return stop(), insertLink();
        if (k === "enter") return stop(), run(toggleTaskLines);
        if (["0", "1", "2", "3"].includes(k)) return stop(), applyEdit(setHeading(v, s, Number(k)));
      } else {
        if (k === "d") return stop(), run(duplicateLines);
        if (k === "x") return stop(), wrap("~~");
      }
    }

    // Alt+↑/↓ 줄 이동
    if (e.altKey && !mod && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      stop();
      return run((v2, s2, e2) => moveLines(v2, s2, e2, e.key === "ArrowUp" ? -1 : 1));
    }

    if (e.key === "Enter" && !mod && !e.altKey) {
      if (e.shiftKey) return stop(), run(handleShiftEnter);
      const ed = handleEnter(v, s, end);
      if (ed) {
        stop();
        applyEdit(ed);
      }
      return;
    }

    if (e.key === "Tab" && !mod) {
      stop();
      if (e.shiftKey) return run((v2, s2, e2) => shiftLines(v2, s2, e2, true));
      // 목록 줄이거나 여러 줄 선택 → 들여쓰기, 그 외에는 공백 2칸
      if (s !== end || isListLine(v, s)) return run((v2, s2, e2) => shiftLines(v2, s2, e2, false));
      return insertText("  ");
    }

    if (e.key === "Escape") return stop(), onExitEdit();

    // 텍스트를 선택한 채로 * ` ~ ( [ " 를 누르면 감싸기
    if (s !== end && !mod && !e.altKey && WRAP_PAIRS[e.key]) {
      stop();
      return wrap(e.key, WRAP_PAIRS[e.key]);
    }
  };

  // 텍스트를 선택한 상태에서 URL을 붙여넣으면 자동으로 [선택](URL) 링크로 만든다
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const ta = taRef.current;
    const text = e.clipboardData.getData("text/plain").trim();
    if (!ta || ta.selectionStart === ta.selectionEnd || !URL_RE.test(text)) return;
    e.preventDefault();
    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    replaceRange(ta.selectionStart, ta.selectionEnd, `[${sel}](${text})`);
  };

  // 분할 보기: 편집기 스크롤에 맞춰 미리보기도 비율대로 스크롤
  const onSourceScroll = () => {
    const ta = taRef.current;
    const pv = previewRef.current;
    if (!ta || !pv || mode !== "split") return;
    const ratio = ta.scrollTop / Math.max(1, ta.scrollHeight - ta.clientHeight);
    pv.scrollTop = ratio * (pv.scrollHeight - pv.clientHeight);
  };

  // ── 미리보기 클릭: 링크 열기 / 체크박스 토글 ──────────────
  const onPreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;

    if (target instanceof HTMLInputElement && target.type === "checkbox") {
      e.preventDefault();
      const boxes = Array.from(e.currentTarget.querySelectorAll('input[type="checkbox"]'));
      const next = toggleTaskAt(value, boxes.indexOf(target));
      if (next !== null) onChange(next);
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
    <div className={`editor mode-${mode}`}>
      {mode !== "preview" && (
        <div className="editor-pane">
          <div className="toolbar" role="toolbar" aria-label="서식">
            {tools.map((t, i) =>
              t === "|" ? (
                <span key={i} className="sep" />
              ) : (
                <button key={t.label} className="tool" title={t.label} aria-label={t.label} onClick={t.run}>
                  <t.Icon size={16} strokeWidth={1.9} />
                </button>
              ),
            )}
          </div>
          <textarea
            ref={taRef}
            className="source"
            value={value}
            spellCheck={false}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onScroll={onSourceScroll}
            placeholder="마크다운으로 작성하세요…  (Esc: 보기 모드)"
          />
        </div>
      )}
      {mode !== "edit" && (
        <div className="preview-pane" ref={previewRef}>
          <article
            className="markdown-body"
            onClick={onPreviewClick}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
      )}
    </div>
  );
}
