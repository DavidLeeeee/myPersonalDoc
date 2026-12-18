export function WelcomeScreen({
  recent,
  onChoose,
  onOpenRecent,
}: {
  recent: string[];
  onChoose: () => void;
  onOpenRecent: (path: string) => void;
}) {
  return (
    <div className="welcome">
      <div className="welcome-card">
        <h1>myPersonalDoc</h1>
        <p className="muted">
          문서를 보관할 폴더를 선택하세요. 폴더째로 옮기면 다른 컴퓨터에서도 그대로 이어서 쓸 수 있습니다.
        </p>
        <button className="primary big" onClick={onChoose}>
          폴더 열기
        </button>

        <pre className="layout-hint">{`[선택 폴더]/
  [주제]/
    2026-12/
      2026-12-18/
        문서 제목.md`}</pre>

        {recent.length > 0 && (
          <div className="recent">
            <h4>최근 폴더</h4>
            <ul>
              {recent.map((p) => (
                <li key={p}>
                  <button className="link" onClick={() => onOpenRecent(p)} title={p}>
                    {p}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
