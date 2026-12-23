// 원문 편집기(CodeMirror)에서 ==텍스트== 를 하이라이트로 보여 준다.
// - 커서가 닿아 있지 않으면 == 를 숨기고 글자만 노란색으로
// - 커서가 하이라이트에 닿으면 == 를 흐리게 드러내서 경계를 고칠 수 있게
// - 숨긴 == 는 커서가 한 번에 건너뛴다 (atomicRanges)
// 원문 파일에는 그대로 ==텍스트== 로 저장된다.

import { RangeSet, RangeSetBuilder, type EditorState } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { MARK_RE } from "./editing";

const markText = Decoration.mark({ class: "cm-hl" });
const markerShown = Decoration.mark({ class: "cm-hl-marker" });
const markerHidden = Decoration.replace({});

interface Built {
  decorations: DecorationSet;
  hidden: RangeSet<Decoration>;
}

function build(state: EditorState): Built {
  const deco = new RangeSetBuilder<Decoration>();
  const hidden = new RangeSetBuilder<Decoration>();
  const ranges = state.selection.ranges;
  let fence = false;

  for (let n = 1; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    if (/^\s*(```|~~~)/.test(line.text)) {
      fence = !fence;
      continue;
    }
    if (fence || !line.text.includes("==")) continue;

    for (const m of line.text.matchAll(MARK_RE)) {
      const from = line.from + m.index!;
      const to = from + m[0].length;
      const touching = ranges.some((r) => r.from <= to && r.to >= from);
      if (touching) {
        deco.add(from, from + 2, markerShown);
        deco.add(from + 2, to - 2, markText);
        deco.add(to - 2, to, markerShown);
      } else {
        deco.add(from, from + 2, markerHidden);
        hidden.add(from, from + 2, markerHidden);
        deco.add(from + 2, to - 2, markText);
        deco.add(to - 2, to, markerHidden);
        hidden.add(to - 2, to, markerHidden);
      }
    }
  }
  return { decorations: deco.finish(), hidden: hidden.finish() };
}

const highlightPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    hidden: RangeSet<Decoration>;
    constructor(view: EditorView) {
      ({ decorations: this.decorations, hidden: this.hidden } = build(view.state));
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.selectionSet) {
        ({ decorations: this.decorations, hidden: this.hidden } = build(u.state));
      }
    }
  },
  { decorations: (v) => v.decorations },
);

export const highlightMarks = [
  highlightPlugin,
  EditorView.atomicRanges.of((view) => view.plugin(highlightPlugin)?.hidden ?? RangeSet.empty),
];
