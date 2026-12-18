import { useMemo } from "react";
import type { DocMeta } from "../api";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function dayLabel(date: string): string {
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

/** 문서 목록: 월 → 날짜 → 문서 순으로 묶어서 표시 */
export function DocList({
  topic,
  docs,
  current,
  onOpen,
  onCreate,
  onCollapse,
}: {
  topic: string | null;
  docs: DocMeta[];
  current: string | null;
  onOpen: (doc: DocMeta) => void;
  onCreate: () => void;
  onCollapse: () => void;
}) {
  const collapseBtn = (
    <button className="ghost icon collapse-btn" onClick={onCollapse} title="탐색 탭 닫기 (Ctrl+\)">
      «
    </button>
  );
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

  if (!topic) {
    return (
      <section className="doclist">
        <div className="doclist-head">
          <h2 className="muted">탐색</h2>
          {collapseBtn}
        </div>
        <div className="doclist-empty muted">왼쪽에서 주제를 선택하세요</div>
      </section>
    );
  }

  return (
    <section className="doclist">
      <div className="doclist-head">
        <h2 title={topic}>{topic}</h2>
        <div className="doclist-head-actions">
          <button className="primary small" onClick={onCreate} title="Ctrl+N">
            ＋ 새 문서
          </button>
          {collapseBtn}
        </div>
      </div>
      <div className="doclist-body">
        {[...groups.entries()].map(([month, days]) => (
          <div key={month} className="month-group">
            <div className="month-label">{monthLabel(month)}</div>
            {[...days.entries()].map(([date, items]) => (
              <div key={date} className="day-group">
                <div className="day-label">{dayLabel(date)}</div>
                <ul>
                  {items.map((d) => (
                    <li
                      key={d.path}
                      className={d.path === current ? "active" : ""}
                      onClick={() => onOpen(d)}
                      title={d.path}
                    >
                      <span className="doc-title">{d.title}</span>
                      <span className="doc-time">{timeLabel(d.modified)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ))}
        {docs.length === 0 && (
          <div className="doclist-empty muted">
            아직 문서가 없습니다.
            <br />
            <button className="link" onClick={onCreate}>
              새 문서 만들기
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
