import { useEffect, useRef, useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";

export type MenuEntry =
  | { label: string; onClick: () => void; icon?: ReactNode; hint?: string; danger?: boolean }
  | "separator";

/** 더보기(⋯) 버튼 + 드롭다운 메뉴. 바깥 클릭 / Esc로 닫힘 */
export function Menu({ items, title = "더보기" }: { items: MenuEntry[]; title?: string }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="menu" ref={boxRef}>
      <button
        className={`icon-btn ${open ? "pressed" : ""}`}
        title={title}
        aria-label={title}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <MoreHorizontal size={18} />
      </button>
      {open && (
        <ul className="menu-list" role="menu">
          {items.map((it, i) =>
            it === "separator" ? (
              <li key={i} className="menu-sep" role="separator" />
            ) : (
              <li key={i} role="none">
                <button
                  role="menuitem"
                  className={it.danger ? "danger" : ""}
                  onClick={() => {
                    setOpen(false);
                    it.onClick();
                  }}
                >
                  <span className="menu-icon">{it.icon}</span>
                  <span className="menu-label">{it.label}</span>
                  {it.hint && <kbd>{it.hint}</kbd>}
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
