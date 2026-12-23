const GROUPS: { title: string; rows: [string, string][] }[] = [
  {
    title: "전체",
    rows: [
      ["Ctrl+N", "새 문서"],
      ["Ctrl+P", "검색"],
      ["Ctrl+S", "즉시 저장 (기본은 자동 저장)"],
      ["Ctrl+E", "보기 ↔ 편집(분할) 전환"],
      ["Ctrl+\\", "탐색 탭 열기/닫기"],
    ],
  },
  {
    title: "목록·줄 편집",
    rows: [
      ["Enter", "목록·체크리스트·번호·인용 자동 이어쓰기 (빈 항목에서 누르면 목록 끝)"],
      ["Shift+Enter", "기호 없이 줄바꿈 (같은 항목 안에서 다음 줄)"],
      ["Tab / Shift+Tab", "들여쓰기 / 내어쓰기 (여러 줄 선택 가능)"],
      ["Ctrl+Enter", "체크박스 만들기 / 체크 전환"],
      ["Alt+↑ / Alt+↓", "줄 위/아래로 이동"],
      ["Ctrl+Shift+D", "줄 복제"],
      ["Ctrl+1 / 2 / 3", "제목 수준 지정 (Ctrl+0 해제)"],
    ],
  },
  {
    title: "글자 꾸미기",
    rows: [
      ["Ctrl+B / Ctrl+I", "굵게 / 기울임"],
      ["Ctrl+Shift+X", "취소선"],
      ["Ctrl+K", "링크"],
      ["선택 후 * ` ~ ( [ \"", "선택한 글자를 감싸기"],
      ["선택 후 URL 붙여넣기", "[선택한 글자](URL) 링크로 변환"],
    ],
  },
  {
    title: "형광펜",
    rows: [
      ["툴바의 형광펜 버튼", "켜고 원문이나 미리보기에서 드래그하면 노란색으로 칠하기 (==텍스트==)"],
      ["칠한 곳을 다시 드래그", "그 부분만 지우기"],
      ["Ctrl+Z / Ctrl+Y", "되돌리기 / 다시 하기 (드래그 한 번 = 한 단계, 미리보기에서 칠한 것도 포함)"],
      ["Ctrl+Shift+H", "선택한 글자 칠하기 / 지우기 (형광펜을 켜지 않아도 됨)"],
      ["Esc", "형광펜 끄기"],
    ],
  },
  {
    title: "보기 모드",
    rows: [
      ["체크박스 클릭", "보기 모드에서도 바로 체크/해제 (자동 저장)"],
      ["Esc (편집 중)", "보기 모드로 돌아가기"],
    ],
  },
];

export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal help" onMouseDown={(e) => e.stopPropagation()}>
        <div className="help-head">
          <h3>단축키 · 편의 기능</h3>
          <button className="ghost small" onClick={onClose}>
            닫기
          </button>
        </div>
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h4>{g.title}</h4>
            <table>
              <tbody>
                {g.rows.map(([k, d]) => (
                  <tr key={k}>
                    <td>
                      <kbd>{k}</kbd>
                    </td>
                    <td>{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </div>
  );
}
