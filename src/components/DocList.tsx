import { useMemo, type ReactNode } from "react";
import { ChevronRight, PanelLeftClose, Plus, Star } from "lucide-react";
import type { DocMeta } from "../api";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** 접기 상태 키: 주제의 즐겨찾기 바 */
export const favKey = (topic: string) => `${topic}|★`;
/** 접기 상태 키: 주제의 월 묶음 */
export const monthKey = (topic: string, month: string) => `${topic}|${month}`;

export function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const wd = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  return `${m}월 ${d}일 (${wd})`;
}

function monthLabel(month: string): string {
  const [y, m] = month.split("-");
  return `${y}년 ${Number(m)}월`;
}

/** 2026-12-18 → 12.18 */
function shortDate(date: string): string {
  const [, m, d] = date.split("-");
  return `${Number(m)}.${Number(d)}`;
}

function timeLabel(ms: number): string {
  const t = new Date(ms);
  return `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
}

/** 접을 수 있는 묶음의 머리줄 */
function GroupHeader({
  open,
  onToggle,
  icon,
  label,
  count,
  className = "",
}: {
  open: boolean;
  onToggle: () => void;
  icon?: ReactNode;
  label: string;
  count: number;
  className?: string;
}) {
  return (
    <button className={`group-head ${className}`} onClick={onToggle} aria-expanded={open}>
      <ChevronRight size={14} className={`chev ${open ? "open" : ""}`} />
      {icon}
      <span className="group-label">{label}</span>
      <span className="group-count">{count}</span>
    </button>
  );
}

/**
 * 탐색 탭
 * - 맨 위: 이 주제의 즐겨찾기 (날짜와 상관없이 항상 표시, 접기 가능)
 * - 아래: 선택한 주제의 문서를 월 → 날짜 순으로 (월 단위로 접기 가능)
 */
export function DocList({
  topic,
  docs,
  favorites,
  current,
  collapsed,
  onToggleGroup,
  onOpen,
  onCreate,
  onCollapse,
  children,
}: {
  topic: string | null;
  docs: DocMeta[];
  favorites: DocMeta[];
  current: string | null;
  collapsed: Set<string>;
  onToggleGroup: (key: string) => void;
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

  const favOpen = !!topic && !collapsed.has(favKey(topic));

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
          <button className="icon-btn" onClick={onCollapse} title="탐색 탭 닫기 (Ctrl+\)" aria-label="탐색 탭 닫기">
            <PanelLeftClose size={16} />
          </button>
        </div>
      </div>

      <div className="doclist-body">
        {/* ── 이 주제의 즐겨찾기 ── */}
        {topic && (
          <div className="fav-section">
            <GroupHeader
              className="fav-head"
              open={favOpen}
              onToggle={() => onToggleGroup(favKey(topic))}
              icon={<Star size={13} className="fav-star" />}
              label="즐겨찾기"
              count={favorites.length}
            />
            {favOpen && (
              <ul>
                {favorites.map((d) => (
                  <li key={d.path}>
                    <button
                      className={`doc-item ${d.path === current ? "active" : ""}`}
                      onClick={() => onOpen(d)}
                    >
                      <span className="doc-title">{d.title}</span>
                      <span className="doc-time">{shortDate(d.date)}</span>
                    </button>
                  </li>
                ))}
                {favorites.length === 0 && (
                  <li className="fav-hint">
                    문서 제목 옆 <Star size={12} /> 을 누르면 날짜와 상관없이 이 주제의 맨 위에 고정됩니다.
                  </li>
                )}
              </ul>
            )}
          </div>
        )}

        {/* ── 주제 문서 (월별) ── */}
        {!topic && <div className="doclist-empty">왼쪽에서 주제를 고르면 문서가 여기에 날짜별로 정리됩니다.</div>}

        {topic &&
          [...groups.entries()].map(([month, days]) => {
            const key = monthKey(topic, month);
            const open = !collapsed.has(key);
            const count = [...days.values()].reduce((n, items) => n + items.length, 0);
            return (
              <div key={month} className="month-group">
                <GroupHeader
                  className="month-head"
                  open={open}
                  onToggle={() => onToggleGroup(key)}
                  label={monthLabel(month)}
                  count={count}
                />
                {open &&
                  [...days.entries()].map(([date, items]) => (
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
            );
          })}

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
