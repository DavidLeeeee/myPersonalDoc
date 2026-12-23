// 마크다운 입력 편의 기능 — 순수 함수 모음 (DOM 없음, 테스트 가능)
// 각 함수는 "어느 범위를 무엇으로 바꾸고 커서를 어디에 둘지"(TextEdit)를 돌려준다.
// 해당 없음이면 null → 편집기가 기본 동작을 한다.

export interface TextEdit {
  start: number;
  end: number;
  text: string;
  selStart: number;
  selEnd: number;
}

/** 들여쓰기 / 목록 기호 / 공백 / 체크박스  예) "  - [ ] " , "1. " */
const LIST_RE = /^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\](?:\s+|$))?/;
/** 인용 접두어 예) "> ", "> > " */
const QUOTE_RE = /^(\s*(?:>\s?)+)/;
/** 체크박스 항목 (인용 안 목록 포함) */
const TASK_RE = /^((?:\s*>)*\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/;

interface Line {
  start: number;
  end: number;
  text: string;
}

export function lineAt(v: string, pos: number): Line {
  const start = v.lastIndexOf("\n", pos - 1) + 1;
  let end = v.indexOf("\n", pos);
  if (end === -1) end = v.length;
  return { start, end, text: v.slice(start, end) };
}

/** 선택 영역이 걸친 줄 전체 */
function linesRange(v: string, s: number, e: number) {
  const start = v.lastIndexOf("\n", s - 1) + 1;
  // 다음 줄 맨 앞까지 선택된 경우 그 줄은 제외
  const last = e > s && v[e - 1] === "\n" ? e - 1 : e;
  let end = v.indexOf("\n", last);
  if (end === -1) end = v.length;
  return { start, end, lines: v.slice(start, end).split("\n") };
}

const leading = (s: string) => s.match(/^\s*/)![0];

/** 커서가 ``` 코드 블록 안에 있는지 */
export function inCodeFence(v: string, pos: number): boolean {
  const before = v.slice(0, lineAt(v, pos).start);
  const fences = before.match(/^\s*(```|~~~)/gm);
  return !!fences && fences.length % 2 === 1;
}

const caret = (start: number, end: number, text: string): TextEdit => ({
  start,
  end,
  text,
  selStart: start + text.length,
  selEnd: start + text.length,
});

/**
 * Enter
 * - 목록/체크리스트/번호 목록: 다음 항목 기호 자동 입력 (번호는 +1)
 * - 내용 없는 항목에서 Enter: 목록 끝내기 (중첩이면 한 단계 내어쓰기)
 * - 인용(>): 다음 줄도 인용, 빈 인용 줄이면 인용 끝내기
 * - 들여쓴 줄 / 코드 블록 안: 들여쓰기 유지
 */
export function handleEnter(v: string, s: number, e: number): TextEdit | null {
  if (s !== e) return null;
  const line = lineAt(v, s);
  const indent = leading(line.text);
  const col = s - line.start;

  if (inCodeFence(v, s)) {
    return indent ? caret(s, s, "\n" + indent.slice(0, col)) : null;
  }

  const m = LIST_RE.exec(line.text);
  if (m && col >= m[0].length) {
    const rest = line.text.slice(m[0].length);
    if (rest.trim() === "" && s === line.end) {
      if (m[1].length > 0) {
        // 중첩 항목 → 부모 수준으로 내어쓰기
        const parent = parentIndent(v, line.start, m[1].length);
        const text = parent + line.text.slice(m[1].length);
        return caret(line.start, line.end, text);
      }
      return caret(line.start, line.end, ""); // 목록 끝내기
    }
    return caret(s, s, "\n" + nextItem(m));
  }

  const q = QUOTE_RE.exec(line.text);
  if (q && col >= q[1].length) {
    if (line.text.slice(q[1].length).trim() === "" && s === line.end) {
      return caret(line.start, line.end, "");
    }
    return caret(s, s, "\n" + q[1]);
  }

  if (indent && col >= indent.length) {
    // 공백만 있는 줄에서 Enter → 들여쓰기 끝내기
    if (line.text.trim() === "" && s === line.end) return caret(line.start, line.end, "");
    // Shift+Enter로 이어 쓴 줄이면 → 그 항목의 다음 항목 만들기
    const owner = listOwner(v, line.start, indent.length);
    if (owner) return caret(s, s, "\n" + nextItem(owner));
    return caret(s, s, "\n" + indent);
  }
  return null;
}

/** 다음 목록 항목의 접두어 (번호는 +1, 체크박스는 빈 칸으로) */
function nextItem(m: RegExpExecArray): string {
  let marker = m[2];
  if (/^\d/.test(marker)) marker = `${parseInt(marker, 10) + 1}${marker.slice(-1)}`;
  return `${m[1]}${marker}${m[3]}${m[4] ? "[ ] " : ""}`;
}

/** 들여쓴 줄이 어떤 목록 항목의 이어 쓴 줄인지 찾기 (항목 내용 위치 == 들여쓰기) */
function listOwner(v: string, lineStart: number, indentLen: number): RegExpExecArray | null {
  let pos = lineStart - 1;
  while (pos > 0) {
    const l = lineAt(v, pos);
    if (l.text.trim() !== "") {
      const m = LIST_RE.exec(l.text);
      if (m && m[1].length + m[2].length + m[3].length === indentLen) return m;
      if (leading(l.text).length < indentLen) return null;
    }
    pos = l.start - 1;
  }
  return null;
}

/**
 * Shift+Enter: 목록 기호 없이 줄바꿈.
 * 목록 안이면 같은 항목 안에서 다음 줄로 (내용 위치에 맞춰 들여씀).
 */
export function handleShiftEnter(v: string, s: number, e: number): TextEdit {
  const line = lineAt(v, s);
  const m = LIST_RE.exec(line.text);
  const q = QUOTE_RE.exec(line.text);
  let pad = leading(line.text);
  if (m) pad = " ".repeat(m[1].length + m[2].length + m[3].length);
  else if (q) pad = q[1];
  return caret(s, e, "\n" + pad);
}

/** 위쪽에서 들여쓰기가 더 얕은 가장 가까운 줄의 들여쓰기 (= 부모) */
function parentIndent(v: string, lineStart: number, indentLen: number): string {
  let pos = lineStart - 1;
  while (pos > 0) {
    const l = lineAt(v, pos);
    const ind = leading(l.text);
    if (l.text.trim() !== "" && ind.length < indentLen) return ind;
    pos = l.start - 1;
  }
  return "";
}

/** 바로 위 같은 수준의 목록 항목 아래로 들어갈 때 필요한 칸 수 ("- "=2, "1. "=3) */
function indentUnit(v: string, lineStart: number, curIndent: number): number {
  let pos = lineStart - 1;
  while (pos > 0) {
    const l = lineAt(v, pos);
    if (l.text.trim() !== "") {
      const m = LIST_RE.exec(l.text);
      if (m && m[1].length === curIndent) return m[2].length + m[3].length;
      return 2;
    }
    pos = l.start - 1;
  }
  return 2;
}

export function isListLine(v: string, pos: number): boolean {
  return LIST_RE.test(lineAt(v, pos).text);
}

/** Tab / Shift+Tab: 선택한 줄들 들여쓰기 / 내어쓰기 */
export function shiftLines(v: string, s: number, e: number, outdent: boolean): TextEdit | null {
  const r = linesRange(v, s, e);
  const firstIndent = leading(r.lines[0]).length;
  let delta: number;
  if (outdent) {
    delta = -(firstIndent - parentIndent(v, r.start, firstIndent).length);
    if (delta === 0) {
      // 첫 줄이 이미 맨 앞이면 다른 줄에서라도 2칸씩
      if (r.lines.every((l) => leading(l).length === 0)) return null;
      delta = -2;
    }
  } else {
    delta = indentUnit(v, r.start, firstIndent);
  }
  const out = r.lines.map((l) => {
    if (l.trim() === "") return l;
    if (delta > 0) return " ".repeat(delta) + l;
    const cut = Math.min(-delta, leading(l).length);
    return l.slice(cut);
  });
  const text = out.join("\n");
  if (s === e) {
    const d = out[0].length - r.lines[0].length;
    const p = Math.max(r.start, s + d);
    return { start: r.start, end: r.end, text, selStart: p, selEnd: p };
  }
  return { start: r.start, end: r.end, text, selStart: r.start, selEnd: r.start + text.length };
}

/** Alt+↑ / Alt+↓: 줄(또는 선택한 여러 줄) 위아래로 이동 */
export function moveLines(v: string, s: number, e: number, dir: -1 | 1): TextEdit | null {
  const r = linesRange(v, s, e);
  const block = v.slice(r.start, r.end);
  if (dir < 0) {
    if (r.start === 0) return null;
    const prev = lineAt(v, r.start - 1);
    const shift = prev.text.length + 1;
    return { start: prev.start, end: r.end, text: `${block}\n${prev.text}`, selStart: s - shift, selEnd: e - shift };
  }
  if (r.end >= v.length) return null;
  const next = lineAt(v, r.end + 1);
  const shift = next.text.length + 1;
  return { start: r.start, end: next.end, text: `${next.text}\n${block}`, selStart: s + shift, selEnd: e + shift };
}

/** Ctrl+Shift+D: 줄 복제 */
export function duplicateLines(v: string, s: number, e: number): TextEdit {
  const r = linesRange(v, s, e);
  const block = v.slice(r.start, r.end);
  const shift = block.length + 1;
  return { start: r.end, end: r.end, text: "\n" + block, selStart: s + shift, selEnd: e + shift };
}

/** Ctrl+Enter: 체크 상태 전환. 목록이면 체크박스 추가, 일반 줄이면 "- [ ] " 붙이기 */
export function toggleTaskLines(v: string, s: number, e: number): TextEdit {
  const r = linesRange(v, s, e);
  const out = r.lines.map((l) => {
    const t = TASK_RE.exec(l);
    if (t) return t[1] + (t[2] === " " ? "x" : " ") + t[3] + l.slice(t[0].length);
    const m = LIST_RE.exec(l);
    if (m) return l.slice(0, m[0].length) + "[ ] " + l.slice(m[0].length);
    const ind = leading(l);
    return `${ind}- [ ] ${l.slice(ind.length)}`;
  });
  const text = out.join("\n");
  if (s === e) {
    const d = out[0].length - r.lines[0].length;
    const p = Math.max(r.start, s + d);
    return { start: r.start, end: r.end, text, selStart: p, selEnd: p };
  }
  return { start: r.start, end: r.end, text, selStart: r.start, selEnd: r.start + text.length };
}

/** Ctrl+1~3: 제목 수준 지정 (같은 수준이면 해제), Ctrl+0: 제목 해제 */
export function setHeading(v: string, s: number, level: number): TextEdit {
  const line = lineAt(v, s);
  const m = /^(#{1,6})\s+/.exec(line.text);
  const body = m ? line.text.slice(m[0].length) : line.text;
  const same = m && m[1].length === level;
  const text = level === 0 || same ? body : `${"#".repeat(level)} ${body}`;
  const p = Math.max(line.start, s + (text.length - line.text.length));
  return { start: line.start, end: line.end, text, selStart: p, selEnd: p };
}

/** 미리보기에서 n번째 체크박스를 눌렀을 때 원문의 해당 체크 상태를 뒤집는다 */
export function toggleTaskAt(src: string, index: number): string | null {
  const lines = src.split("\n");
  let n = 0;
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const t = TASK_RE.exec(lines[i]);
    if (!t) continue;
    if (n === index) {
      lines[i] = t[1] + (t[2] === " " ? "x" : " ") + t[3] + lines[i].slice(t[0].length);
      return lines.join("\n");
    }
    n++;
  }
  return null;
}

/** 선택한 채로 입력하면 선택 영역을 감싸는 문자 */
export const WRAP_PAIRS: Record<string, string> = {
  "*": "*",
  _: "_",
  "`": "`",
  "~": "~",
  '"': '"',
  "(": ")",
  "[": "]",
};

// ───────────────────────── 형광펜 (==텍스트==) ─────────────────────────

/** 하이라이트 문법: ==텍스트==  (한 줄 안, 앞뒤 공백 없이). markdown.ts 의 렌더링 규칙과 같다 */
export const MARK_RE = /==(?=[^\s=])([^\n]*?[^\s=])==(?!=)/g;

/** 줄 앞의 마크다운 기호 (인용, 제목, 목록, 번호, 체크박스) — 칠하지 않는 부분 */
const LINE_PREFIX_RE = /^\s*(?:>\s?)*\s*(?:#{1,6}\s+|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)?/;

/** 줄을 "칠해진 글자 표시"가 붙은 순수 글자 배열로 바꾼다 */
function parseMarks(line: string) {
  const chars: string[] = [];
  const on: boolean[] = [];
  // 원문 위치 → 순수 글자 위치 (마커 안쪽 위치는 가까운 글자로)
  const map: number[] = new Array(line.length + 1);
  let last = 0;
  const push = (from: number, to: number, flag: boolean) => {
    for (let i = from; i < to; i++) {
      map[i] = chars.length;
      chars.push(line[i]);
      on.push(flag);
    }
  };
  for (const m of line.matchAll(MARK_RE)) {
    const start = m.index!;
    push(last, start, false);
    map[start] = map[start + 1] = chars.length; // 여는 ==
    push(start + 2, start + 2 + m[1].length, true);
    const close = start + 2 + m[1].length;
    map[close] = map[close + 1] = chars.length; // 닫는 ==
    last = close + 2;
  }
  push(last, line.length, false);
  map[line.length] = chars.length;
  return { chars, on, map };
}

/** 표시에 따라 ==…== 를 다시 붙인다. 칠한 구간 양 끝의 공백은 바깥으로 뺀다 */
function buildMarks(chars: string[], on: boolean[]): string {
  const flags = on.slice();
  // 공백만 칠해진 가장자리는 해제
  for (let i = 0; i < chars.length; i++) {
    if (!flags[i]) continue;
    let j = i;
    while (j < chars.length && flags[j]) j++;
    let a = i;
    let b = j;
    while (a < b && /\s/.test(chars[a])) flags[a++] = false;
    while (b > a && /\s/.test(chars[b - 1])) flags[--b] = false;
    i = j;
  }
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    if (flags[i] && (i === 0 || !flags[i - 1])) out += "==";
    out += chars[i];
    if (flags[i] && (i === chars.length - 1 || !flags[i + 1])) out += "==";
  }
  return out;
}

/**
 * 형광펜: 선택 영역을 칠한다. 이미 전부 칠해진 곳이면 지운다(지우개).
 * - 기존 하이라이트와 겹치면 하나로 합친다
 * - 여러 줄이면 줄마다 따로 칠한다 (목록·제목 기호, 코드 블록, 표 구분선은 건너뜀)
 * 바뀐 것이 없으면 null
 */
export function toggleHighlight(v: string, s: number, e: number): TextEdit | null {
  if (s > e) [s, e] = [e, s];
  if (s === e) return null;
  const first = lineAt(v, s);
  const last = lineAt(v, Math.max(s, e - (v[e - 1] === "\n" ? 1 : 0)));
  const block = v.slice(first.start, last.end);
  const lines = block.split("\n");

  // 1단계: 줄마다 선택 구간 계산 + 전부 칠해져 있는지 확인
  type Seg = { idx: number; pa: number; pb: number; parsed: ReturnType<typeof parseMarks> };
  const segs: Seg[] = [];
  let offset = first.start;
  let fence = inCodeFence(v, first.start);
  lines.forEach((line, idx) => {
    const lineStart = offset;
    offset += line.length + 1;
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      return;
    }
    if (fence) return;
    if (/^\s*\|?\s*:?-{3,}/.test(line) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) return; // 표 구분선·가로줄
    const prefix = LINE_PREFIX_RE.exec(line)![0].length;
    let a = Math.max(s - lineStart, prefix);
    let b = Math.min(e - lineStart, line.length);
    if (a >= b) return;
    const sel = line.slice(a, b);
    if (line.trimStart().startsWith("|") && sel.includes("|")) return; // 표의 칸 경계를 넘는 선택
    const parsed = parseMarks(line);
    const pa = parsed.map[a];
    const pb = parsed.map[b];
    if (pa >= pb) return;
    segs.push({ idx, pa, pb, parsed });
  });
  if (segs.length === 0) return null;

  // 공백을 뺀 선택 글자가 전부 칠해져 있으면 지우개, 아니면 칠하기
  const erase = segs.every(({ pa, pb, parsed }) => {
    for (let i = pa; i < pb; i++) if (!/\s/.test(parsed.chars[i]) && !parsed.on[i]) return false;
    return true;
  });

  // 2단계: 표시를 바꾸고 줄을 다시 만든다
  const out = lines.slice();
  for (const { idx, pa, pb, parsed } of segs) {
    for (let i = pa; i < pb; i++) parsed.on[i] = !erase;
    out[idx] = buildMarks(parsed.chars, parsed.on);
  }
  const text = out.join("\n");
  if (text === block) return null;
  const end = first.start + text.length;
  return { start: first.start, end: last.end, text, selStart: end, selEnd: end };
}
