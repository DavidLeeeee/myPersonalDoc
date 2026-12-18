import { useEffect, useRef, useState } from "react";
import { api, errMsg, type DocMeta } from "../api";

interface Row {
  doc: DocMeta;
  snippet?: string | null;
}

/**
 * 문서 찾기 모달.
 * - mode "search": 제목 + 본문 전체 검색 → 문서 열기
 * - mode "link":   제목/주제로 거르기 → 현재 문서에 링크 삽입
 */
export function DocFinder({
  mode,
  excludePath,
  onPick,
  onClose,
}: {
  mode: "search" | "link";
  excludePath?: string;
  onPick: (doc: DocMeta) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [all, setAll] = useState<DocMeta[]>([]);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  // 링크 모드: 전체 문서 목록을 한 번 불러와 클라이언트에서 거름
  useEffect(() => {
    if (mode !== "link") return;
    api
      .listAllDocuments()
      .then((d) => setAll(d.filter((x) => x.path !== excludePath)))
      .catch((e) => setError(errMsg(e)));
  }, [mode, excludePath]);

  useEffect(() => {
    if (mode === "link") {
      const q = query.trim().toLowerCase();
      setRows(
        all
          .filter((d) => !q || d.title.toLowerCase().includes(q) || d.topic.toLowerCase().includes(q))
          .slice(0, 100)
          .map((doc) => ({ doc })),
      );
      setActive(0);
      return;
    }
    if (!query.trim()) {
      setRows([]);
      return;
    }
    const t = setTimeout(() => {
      api
        .searchDocuments(query)
        .then((hits) => {
          setRows(hits.map((h) => ({ doc: h.doc, snippet: h.snippet })));
          setActive(0);
        })
        .catch((e) => setError(errMsg(e)));
    }, 200);
    return () => clearTimeout(t);
  }, [mode, query, all]);

  const pick = (row?: Row) => {
    if (!row) return;
    onPick(row.doc);
    onClose();
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal finder" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          value={query}
          placeholder={mode === "search" ? "제목·본문 검색…" : "링크할 문서 찾기 (제목/주제)…"}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, rows.length - 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            }
            if (e.key === "Enter") pick(rows[active]);
          }}
        />
        {error && <p className="error">{error}</p>}
        <ul className="finder-list">
          {rows.map((r, i) => (
            <li
              key={r.doc.path}
              className={i === active ? "active" : ""}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(r)}
            >
              <div className="finder-title">
                {r.doc.title}
                <span className="muted">
                  {" "}
                  · {r.doc.topic} · {r.doc.date}
                </span>
              </div>
              {r.snippet && <div className="finder-snippet">{r.snippet}</div>}
            </li>
          ))}
          {rows.length === 0 && (query.trim() || mode === "link") && (
            <li className="empty muted">결과가 없습니다</li>
          )}
        </ul>
      </div>
    </div>
  );
}
