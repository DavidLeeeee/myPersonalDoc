import { useDeferredValue, useImperativeHandle, useMemo, useRef, type Ref } from "react";
import { isExternalUrl, renderMarkdown, resolveLink } from "../markdown";

export type ViewMode = "edit" | "split" | "preview";

export interface EditorHandle {
  insertText: (text: string) => void;
  focus: () => void;
}

const URL_RE = /^(https?:\/\/|mailto:)\S+$/i;

/**
 * 마크다운 편집기 (textarea) + 미리보기.
 * document.execCommand("insertText")로 삽입해서 Ctrl+Z(실행 취소)가 유지되도록 한다.
 */
export function Editor({
  ref,
  docPath,
  value,
  onChange,
  mode,
  onOpenInternal,
  onOpenExternal,
}: {
  ref?: Ref<EditorHandle>;
  docPath: string;
  value: string;
  onChange: (v: string) => void;
  mode: ViewMode;
  onOpenInternal: (path: string) => void;
  onOpenExternal: (url: string) => void;
}) {
  const taRef = useRef<HTMLTextAreaElement>(null);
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
      ta.setRangeText(text, start, end, "end");
      onChange(ta.value);
    }
    if (selStart !== undefined) ta.setSelectionRange(selStart, selEnd ?? selStart);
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

  // ── 키보드 단축키 ──────────────────────────────
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "b") return e.preventDefault(), wrap("**");
      if (k === "i") return e.preventDefault(), wrap("*");
      if (k === "k") return e.preventDefault(), insertLink();
    }
    if (e.key === "Tab" && !mod) {
      e.preventDefault();
      if (e.shiftKey) return;
      insertText("  ");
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

  // ── 미리보기 링크 클릭 ──────────────────────────────
  const onPreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest("a");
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
          <div className="toolbar">
            <button title="제목 (#)" onClick={() => prefixLines("## ")}>H</button>
            <button title="굵게 (Ctrl+B)" onClick={() => wrap("**")}><b>B</b></button>
            <button title="기울임 (Ctrl+I)" onClick={() => wrap("*")}><i>I</i></button>
            <button title="취소선" onClick={() => wrap("~~")}><s>S</s></button>
            <span className="sep" />
            <button title="링크 (Ctrl+K)" onClick={insertLink}>🔗</button>
            <button title="인라인 코드" onClick={() => wrap("`", "`", "code")}>{"</>"}</button>
            <button title="코드 블록" onClick={() => insertBlock("```\n코드\n```")}>{"{ }"}</button>
            <span className="sep" />
            <button title="목록" onClick={() => prefixLines("- ")}>•</button>
            <button title="번호 목록" onClick={() => prefixLines("1. ")}>1.</button>
            <button title="체크리스트" onClick={() => prefixLines("- [ ] ")}>☑</button>
            <button title="인용" onClick={() => prefixLines("> ")}>❝</button>
            <button title="표" onClick={() => insertBlock("| 항목 | 내용 |\n| --- | --- |\n|  |  |")}>▦</button>
            <button title="구분선" onClick={() => insertBlock("---")}>―</button>
          </div>
          <textarea
            ref={taRef}
            className="source"
            value={value}
            spellCheck={false}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            placeholder="마크다운으로 작성하세요…"
          />
        </div>
      )}
      {mode !== "edit" && (
        <div className="preview-pane">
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
