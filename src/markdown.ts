import { Marked, type Token, type TokenizerAndRendererExtension } from "marked";
import DOMPurify from "dompurify";

/** ==텍스트== → <mark> (형광펜). 규칙은 editing.ts 의 MARK_RE 와 같다 */
const highlight: TokenizerAndRendererExtension = {
  name: "mark",
  level: "inline",
  start(src) {
    const i = src.indexOf("==");
    return i < 0 ? undefined : i;
  },
  tokenizer(src) {
    const m = /^==(?=[^\s=])([^\n]*?[^\s=])==(?!=)/.exec(src);
    if (!m) return undefined;
    return { type: "mark", raw: m[0], text: m[1], tokens: this.lexer.inlineTokens(m[1]) };
  },
  renderer(token) {
    return `<mark>${this.parser.parseInline(token.tokens ?? [])}</mark>`;
  },
};

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type WithOffset = Token & { _o?: number };

const marked = new Marked({ gfm: true, breaks: true });
marked.use({
  extensions: [highlight],
  renderer: {
    // 일반 글자에 원문 위치(data-o)를 붙여, 미리보기에서 드래그한 곳을 원문에서 찾을 수 있게 한다
    text(token) {
      const t = token as WithOffset & { text: string; raw: string; tokens?: Token[] };
      if (t.type !== "text" || t.tokens || t._o === undefined || t.raw !== t.text) return false;
      return `<span data-o="${t._o}">${escapeHtml(t.text)}</span>`;
    },
  },
});

/** 하위 토큰 목록들 (원문에 나오는 순서대로) */
function childLists(t: Token): Token[][] {
  const lists: Token[][] = [];
  const any = t as unknown as Record<string, unknown>;
  if (t.type === "list") lists.push(any.items as Token[]);
  else if (t.type === "table") {
    const header = any.header as { tokens: Token[] }[];
    const rows = any.rows as { tokens: Token[] }[][];
    header.forEach((c) => lists.push(c.tokens));
    rows.forEach((r) => r.forEach((c) => lists.push(c.tokens)));
  } else if (Array.isArray(any.tokens)) lists.push(any.tokens as Token[]);
  return lists;
}

/** 토큰마다 원문에서의 시작 위치(_o)를 매긴다. 못 찾으면(들여쓰기가 벗겨진 줄 등) 건너뛴다 */
function assignOffsets(tokens: Token[], src: string, base: number, from = 0): number {
  let cursor = from;
  for (const t of tokens as WithOffset[]) {
    const raw = t.raw ?? "";
    if (!raw) continue;
    const idx = src.indexOf(raw, cursor);
    if (idx < 0) {
      // 인용(>)·들여쓴 목록처럼 기호가 벗겨진 토큰: 안쪽 토큰들을 바깥 원문에서 직접 찾는다
      for (const list of childLists(t)) cursor = assignOffsets(list, src, base, cursor);
      continue;
    }
    t._o = base + idx;
    cursor = idx + raw.length;
    let inner = 0;
    for (const list of childLists(t)) inner = assignOffsets(list, raw, base + idx, inner);
  }
  return cursor;
}

/** 마크다운 → 안전한 HTML (스크립트 등은 DOMPurify가 제거) */
export function renderMarkdown(src: string): string {
  const tokens = marked.lexer(src);
  assignOffsets(tokens, src, 0);
  const html = marked.parser(tokens);
  // 체크박스를 클릭할 수 있게 disabled 제거 (클릭하면 원문의 [ ]/[x]를 바꿈)
  return DOMPurify.sanitize(html).replace(/(<input[^>]*?) disabled=""/g, "$1");
}

export function isExternalUrl(href: string): boolean {
  return /^(https?:|mailto:|tel:)/i.test(href);
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * 현재 문서 경로 기준으로 상대 링크를 워크스페이스 상대 경로로 바꾼다.
 * 예) from "A/2026-12/2026-12-18/x.md", href "../../../B/2026-11/2026-11-01/y.md"
 *     → "B/2026-11/2026-11-01/y.md"
 */
export function resolveLink(fromPath: string, href: string): string {
  const clean = href.split("#")[0].split("?")[0];
  const base = clean.startsWith("/") ? [] : fromPath.split("/").slice(0, -1);
  for (const raw of clean.split("/")) {
    const seg = safeDecode(raw);
    if (seg === "..") base.pop();
    else if (seg !== "." && seg !== "") base.push(seg);
  }
  return base.join("/");
}

/** 문서 A에서 문서 B로 가는 상대 경로 */
export function relativeLink(fromPath: string, toPath: string): string {
  const from = fromPath.split("/").slice(0, -1);
  const to = toPath.split("/");
  let i = 0;
  while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++;
  return [...Array(from.length - i).fill(".."), ...to.slice(i)].join("/");
}

/** 다른 문서로 가는 마크다운 링크. 공백/한글 경로를 위해 <...> 형식 사용 */
export function docLinkMarkdown(fromPath: string, target: { path: string; title: string }): string {
  const label = target.title.replace(/[[\]]/g, "\\$&");
  return `[${label}](<${relativeLink(fromPath, target.path)}>)`;
}
