// 실행: npm test
import * as E from "./editing.ts";
let fails = 0;
function apply(v: string, ed: E.TextEdit | null) { if (!ed) return null; const nv = v.slice(0, ed.start) + ed.text + v.slice(ed.end); return nv.slice(0, ed.selStart) + "|" + nv.slice(ed.selStart); }
function ck(name: string, got: any, exp: any) { const ok = got === exp; if (!ok) fails++; console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `\n  got: ${JSON.stringify(got)}\n  exp: ${JSON.stringify(exp)}`); }
const at = (v: string) => { const i = v.indexOf("|"); return [v.replace("|", ""), i] as const; };
function enter(src: string) { const [v, i] = at(src); return apply(v, E.handleEnter(v, i, i)); }
ck("bullet continue", enter("- a|"), "- a\n- |");
ck("number +1", enter("1. a|"), "1. a\n2. |");
ck("task continue", enter("- [x] done|"), "- [x] done\n- [ ] |");
ck("empty task exits", enter("- a\n- [ ] |"), "- a\n|");
ck("empty bullet exits", enter("- a\n- |"), "- a\n|");
ck("nested empty outdents", enter("- a\n  - |"), "- a\n- |");
ck("quote continue", enter("> hi|"), "> hi\n> |");
ck("empty quote exits", enter("> hi\n> |"), "> hi\n|");
ck("plain -> default", enter("hello|"), null);
ck("indent keep", enter("    code|"), "    code\n    |");
ck("code fence keeps indent only", enter("```\n- a|"), null);
ck("cursor in marker -> default", enter("-| a"), null);
ck("continuation -> next item", enter("- two\n  same item|"), "- two\n  same item\n- |");
ck("numbered continuation", enter("1. a\n   more|"), "1. a\n   more\n2. |");
ck("blank indent line exits", enter("- a\n  more\n  |"), "- a\n  more\n|");
const [v1, i1] = at("- item|");
ck("shift-enter list", apply(v1, E.handleShiftEnter(v1, i1, i1)), "- item\n  |");
const [v2, i2] = at("- a\n- b|");
ck("tab indent under bullet", apply(v2, E.shiftLines(v2, i2, i2, false)), "- a\n  - b|");
const [v3, i3] = at("1. a\n2. b|");
ck("tab indent under number", apply(v3, E.shiftLines(v3, i3, i3, false)), "1. a\n   2. b|");
const [v4, i4] = at("- a\n  - b|");
ck("shift-tab outdent", apply(v4, E.shiftLines(v4, i4, i4, true)), "- a\n- b|");
const [v5, i5] = at("a\nb|\nc");
ck("move up", apply(v5, E.moveLines(v5, i5, i5, -1)), "b|\na\nc");
ck("move down", apply(v5, E.moveLines(v5, i5, i5, 1)), "a\nc\nb|");
ck("duplicate", apply(v5, E.duplicateLines(v5, i5, i5)), "a\nb\nb|\nc");
const [v6, i6] = at("- [ ] todo|");
ck("toggle task on", apply(v6, E.toggleTaskLines(v6, i6, i6)), "- [x] todo|");
const [v7, i7] = at("buy milk|");
ck("toggle plain -> task", apply(v7, E.toggleTaskLines(v7, i7, i7)), "- [ ] buy milk|");
const [v8, i8] = at("- milk|");
ck("toggle list -> task", apply(v8, E.toggleTaskLines(v8, i8, i8)), "- [ ] milk|");
const [v9, i9] = at("Title|");
ck("heading 2", apply(v9, E.setHeading(v9, i9, 2)), "## Title|");
const [v10, i10] = at("## Title|");
ck("heading toggle off", apply(v10, E.setHeading(v10, i10, 2)), "Title|");
ck("heading 1 replace", apply(v10, E.setHeading(v10, i10, 1)), "# Title|");
const src = "- [ ] a\n```\n- [ ] code\n```\n> - [x] q\n1. [ ] n";
ck("toggleAt 0", E.toggleTaskAt(src, 0), src.replace("- [ ] a", "- [x] a"));
ck("toggleAt 1 skips code", E.toggleTaskAt(src, 1), src.replace("> - [x] q", "> - [ ] q"));
ck("toggleAt 2", E.toggleTaskAt(src, 2), src.replace("1. [ ] n", "1. [x] n"));

// ── 형광펜 ──
function hl(src: string) {
  // « » 사이가 드래그한 영역
  const s = src.indexOf("«"), e = src.indexOf("»") - 1;
  const v = src.replace("«", "").replace("»", "");
  const ed = E.toggleHighlight(v, s, e);
  return ed ? v.slice(0, ed.start) + ed.text + v.slice(ed.end) : null;
}
ck("hl basic", hl("오늘 «중요한 일»을 했다"), "오늘 ==중요한 일==을 했다");
ck("hl trims spaces", hl("a« word »b"), "a ==word== b");
ck("hl erase all", hl("오늘 «==중요한 일==»을"), "오늘 중요한 일을");
ck("hl erase inside", hl("==abc«de»fg=="), "==abc==de==fg==");
ck("hl merge overlap", hl("==abc== d«ef gh»i"), "==abc== d==ef gh==i");
ck("hl merge both", hl("==ab==c«d==ef==g»h"), "==ab==c==defg==h");
ck("hl join adjacent", hl("==ab==«cd»"), "==abcd==");
ck("hl list prefix kept", hl("«- 할 일 하나\n- 할 일 둘»"), "- ==할 일 하나==\n- ==할 일 둘==");
ck("hl heading prefix", hl("«## 제목»"), "## ==제목==");
ck("hl task prefix", hl("«- [ ] 체크 항목»"), "- [ ] ==체크 항목==");
ck("hl skips code fence", hl("«a\n```\ncode\n```\nb»"), "==a==\n```\ncode\n```\n==b==");
ck("hl skips blank", hl("«x\n\ny»"), "==x==\n\n==y==");
ck("hl only spaces -> null", hl("a«   »b"), null);
ck("hl single char", hl("a«b»c"), "a==b==c");
process.exit(fails ? 1 : 0);
