import type { TopicInfo } from "../api";

export function Sidebar({
  root,
  topics,
  selected,
  onSelect,
  onCreate,
  onRename,
  onSearch,
  onChangeFolder,
  onCloseFolder,
}: {
  root: string;
  topics: TopicInfo[];
  selected: string | null;
  onSelect: (name: string) => void;
  onCreate: () => void;
  onRename: (name: string) => void;
  onSearch: () => void;
  onChangeFolder: () => void;
  onCloseFolder: () => void;
}) {
  const folderName = root.split(/[\\/]/).filter(Boolean).pop() ?? root;

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <div className="workspace" title={root}>
          <span className="workspace-name">{folderName}</span>
          <span className="workspace-path">{root}</span>
        </div>
        <div className="row-actions">
          <button className="ghost small" onClick={onChangeFolder} title="다른 폴더 열기">
            폴더 변경
          </button>
          <button className="ghost small" onClick={onCloseFolder} title="폴더 닫기">
            닫기
          </button>
        </div>
      </div>

      <button className="search-btn" onClick={onSearch} title="Ctrl+P">
        🔍 검색 <kbd>Ctrl+P</kbd>
      </button>

      <div className="section-title">
        <span>주제</span>
        <button className="ghost small" onClick={onCreate} title="새 주제">
          ＋
        </button>
      </div>

      <ul className="topic-list">
        {topics.map((t) => (
          <li
            key={t.name}
            className={t.name === selected ? "active" : ""}
            onClick={() => onSelect(t.name)}
            onDoubleClick={() => onRename(t.name)}
            title="더블클릭하면 이름 변경"
          >
            <span className="topic-name">{t.name}</span>
            <span className="count">{t.docCount}</span>
          </li>
        ))}
        {topics.length === 0 && (
          <li className="empty muted" onClick={onCreate}>
            ＋ 첫 주제를 만들어 보세요
          </li>
        )}
      </ul>
    </aside>
  );
}
