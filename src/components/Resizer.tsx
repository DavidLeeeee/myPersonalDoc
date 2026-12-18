import { useRef, useState } from "react";

/**
 * 패널 오른쪽 가장자리의 너비 조절 핸들.
 * 드래그로 조절, 더블클릭으로 기본값 복원, 포커스 후 ←/→ 키로도 조절 가능.
 */
export function Resizer({
  width,
  min,
  max,
  defaultWidth,
  onChange,
  label = "너비 조절",
}: {
  width: number;
  min: number;
  max: number;
  defaultWidth: number;
  onChange: (w: number) => void;
  label?: string;
}) {
  const [dragging, setDragging] = useState(false);
  const start = useRef({ x: 0, w: 0 });
  const clamp = (w: number) => Math.round(Math.min(max, Math.max(min, w)));

  return (
    <div
      className={`resizer ${dragging ? "dragging" : ""}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title="드래그해서 너비 조절 · 더블클릭하면 원래대로"
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, w: width };
        setDragging(true);
        document.body.classList.add("is-resizing");
      }}
      onPointerMove={(e) => {
        if (!dragging) return;
        onChange(clamp(start.current.w + e.clientX - start.current.x));
      }}
      onPointerUp={(e) => {
        e.currentTarget.releasePointerCapture(e.pointerId);
        setDragging(false);
        document.body.classList.remove("is-resizing");
      }}
      onDoubleClick={() => onChange(defaultWidth)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 40 : 10;
        if (e.key === "ArrowLeft") onChange(clamp(width - step));
        if (e.key === "ArrowRight") onChange(clamp(width + step));
      }}
    />
  );
}
