import { Marked } from "marked";
import DOMPurify from "dompurify";

const marked = new Marked({ gfm: true, breaks: true });

/** 마크다운 → 안전한 HTML (스크립트 등은 DOMPurify가 제거) */
export function renderMarkdown(src: string): string {
  const html = marked.parse(src, { async: false }) as string;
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
