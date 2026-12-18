import { useEffect, useRef, useState } from "react";

export type MenuEntry =
  | { label: string; onClick: () => void; hint?: string; danger?: boolean }
  | "separator";

/** ☰ 버튼 + 드롭다운 메뉴. 바깥 클릭 / Esc로 닫힘 */
export function Menu({ items, title = "메뉴" }: { items: MenuEntry[]; title?: string }) {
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
      <button className={`ghost icon ${open ? "pressed" : ""}`} title={title} onClick={() => setOpen((o) => !o)}>
        ☰
      </button>
      {open && (
        <ul className="menu-list">
          {items.map((it, i) =>
            it === "separator" ? (
              <li key={i} className="menu-sep" />
            ) : (
              <li key={i}>
                <button
                  className={it.danger ? "danger" : ""}
                  onClick={() => {
                    setOpen(false);
                    it.onClick();
                  }}
                >
                  <span>{it.label}</span>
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
