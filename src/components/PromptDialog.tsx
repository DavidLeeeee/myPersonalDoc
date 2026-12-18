import { useEffect, useRef, useState } from "react";

export interface PromptRequest {
  title: string;
  label?: string;
  initial?: string;
  placeholder?: string;
  confirmText?: string;
  onSubmit: (value: string) => Promise<void> | void;
}

/** window.prompt 대체 모달 (Tauri 웹뷰에서는 prompt가 동작하지 않음) */
export function PromptDialog({ req, onClose }: { req: PromptRequest; onClose: () => void }) {
  const [value, setValue] = useState(req.initial ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = async () => {
    if (!value.trim() || busy) return;
    setBusy(true);
    try {
      await req.onSubmit(value.trim());
      onClose();
    } catch (e) {
      setError(typeof e === "string" ? e : e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <h3>{req.title}</h3>
        {req.label && <p className="muted">{req.label}</p>}
        <input
          ref={inputRef}
          value={value}
          placeholder={req.placeholder}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) submit();
            if (e.key === "Escape") onClose();
          }}
        />
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button onClick={onClose}>취소</button>
          <button className="primary" disabled={!value.trim() || busy} onClick={submit}>
            {req.confirmText ?? "확인"}
          </button>
        </div>
      </div>
    </div>
  );
}
