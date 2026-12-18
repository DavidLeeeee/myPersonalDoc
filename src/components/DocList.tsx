import { useMemo, type ReactNode } from "react";
import { PanelLeftClose, Plus } from "lucide-react";
import type { DocMeta } from "../api";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const wd = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  return `${m}월 ${d}일 (${wd})`;
}

function monthLabel(month: string): string {
  const [y, m] = month.split("-");
  return `${y}년 ${Number(m)}월`;
}

function timeLabel(ms: number): string {
  const t = new Date(ms);
  return `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
}

/** 탐색 탭: 월 → 날짜 → 문서 순으로 묶어서 표시 */
export function DocList({
  topic,
  docs,
  current,
  onOpen,
  onCreate,
  onCollapse,
  children,
}: {
  topic: string | null;
  docs: DocMeta[];
  current: string | null;
  onOpen: (doc: DocMeta) => void;
  onCreate: () => void;
  onCollapse: () => void;
  /** 너비 조절 핸들 */
  children?: ReactNode;
}) {
  const groups = useMemo(() => {
    const months = new Map<string, Map<string, DocMeta[]>>();
    for (const d of docs) {
      const month = d.date.slice(0, 7);
      if (!months.has(month)) months.set(month, new Map());
      const days = months.get(month)!;
      if (!days.has(d.date)) days.set(d.date, []);
      days.get(d.date)!.push(d);
    }
    return months;
  }, [docs]);

  const collapseBtn = (
    <button className="icon-btn" onClick={onCollapse} title="탐색 탭 닫기 (Ctrl+\)" aria-label="탐색 탭 닫기">
      <PanelLeftClose size={16} />
    </button>
  );

  return (
    <section className="doclist">
      <div className="doclist-head">
        <h2 title={topic ?? undefined} className={topic ? "" : "muted"}>
          {topic ?? "탐색"}
        </h2>
        <div className="icon-row">
          {topic && (
            <button className="icon-btn" onClick={onCreate} title="새 문서 (Ctrl+N)" aria-label="새 문서">
              <Plus size={17} />
            </button>
          )}
          {collapseBtn}
        </div>
      </div>

      <div className="doclist-body">
        {!topic && <div className="doclist-empty">왼쪽에서 주제를 고르면 문서가 여기에 날짜별로 정리됩니다.</div>}

        {[...groups.entries()].map(([month, days]) => (
          <div key={month} className="month-group">
            <div className="month-label">{monthLabel(month)}</div>
            {[...days.entries()].map(([date, items]) => (
              <div key={date} className="day-group">
                <div className="day-label">{dayLabel(date)}</div>
                <ul>
                  {items.map((d) => (
                    <li key={d.path}>
                      <button
                        className={`doc-item ${d.path === current ? "active" : ""}`}
                        onClick={() => onOpen(d)}
                      >
                        <span className="doc-title">{d.title}</span>
                        <span className="doc-time">{timeLabel(d.modified)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ))}

        {topic && docs.length === 0 && (
          <div className="doclist-empty">
            <p>이 주제에는 아직 문서가 없습니다.</p>
            <button className="soft-btn" onClick={onCreate}>
              <Plus size={15} /> 새 문서 만들기
            </button>
          </div>
        )}
      </div>
      {children}
    </section>
  );
}
