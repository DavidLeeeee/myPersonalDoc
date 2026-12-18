import { FolderOpen, LogOut, Plus, Search } from "lucide-react";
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
        <div className="icon-row">
          <button className="icon-btn" onClick={onChangeFolder} title="다른 폴더 열기" aria-label="다른 폴더 열기">
            <FolderOpen size={16} />
          </button>
          <button className="icon-btn" onClick={onCloseFolder} title="폴더 닫기" aria-label="폴더 닫기">
            <LogOut size={16} />
          </button>
        </div>
      </div>

      <button className="search-btn" onClick={onSearch}>
        <Search size={15} />
        <span>검색</span>
        <kbd>Ctrl P</kbd>
      </button>

      <div className="section-title">
        <span>주제</span>
        <button className="icon-btn sm" onClick={onCreate} title="새 주제" aria-label="새 주제">
          <Plus size={15} />
        </button>
      </div>

      <ul className="topic-list">
        {topics.map((t) => (
          <li key={t.name}>
            <button
              className={`topic ${t.name === selected ? "active" : ""}`}
              onClick={() => onSelect(t.name)}
              onDoubleClick={() => onRename(t.name)}
              title="더블클릭하면 이름 변경"
            >
              <span className="topic-name">{t.name}</span>
              <span className="count">{t.docCount}</span>
            </button>
          </li>
        ))}
        {topics.length === 0 && (
          <li>
            <button className="topic empty" onClick={onCreate}>
              <Plus size={14} /> 첫 주제 만들기
            </button>
          </li>
        )}
      </ul>
    </aside>
  );
}
