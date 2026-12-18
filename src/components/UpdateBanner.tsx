import { useEffect, useRef, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { Download, RotateCw, X } from "lucide-react";

/** 다운로드가 끝난 뒤 자동으로 다시 시작하기까지 기다리는 시간(초) */
const RESTART_DELAY_S = 5;

type Phase =
  | { kind: "idle" }
  | { kind: "downloading"; version: string; percent: number | null }
  | { kind: "ready"; version: string; countdown: number | null }
  | { kind: "installing"; version: string }
  | { kind: "error"; message: string };

/**
 * 자동 업데이트
 * 1. 앱을 켜면 GitHub Releases 의 latest.json 을 확인 (설정: tauri.conf.json > plugins.updater)
 * 2. 새 버전이 있으면 바로 내려받고
 * 3. 다 받으면 몇 초 뒤 저장 → 설치 → 다시 시작. "나중에"를 누르면 미루고 버튼으로 직접 설치
 *
 * 개발 모드(npm run tauri dev)에서는 확인하지 않는다.
 */
export function UpdateBanner({ beforeInstall }: { beforeInstall: () => Promise<unknown> }) {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const updateRef = useRef<Update | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (import.meta.env.DEV || started.current) return;
    started.current = true;
    void (async () => {
      try {
        const update = await check();
        if (!update) return;
        updateRef.current = update;
        const version = update.version;
        let total = 0;
        let received = 0;
        setPhase({ kind: "downloading", version, percent: null });
        await update.download((ev) => {
          if (ev.event === "Started") total = ev.data.contentLength ?? 0;
          if (ev.event === "Progress") {
            received += ev.data.chunkLength;
            setPhase({
              kind: "downloading",
              version,
              percent: total ? Math.min(100, Math.round((received / total) * 100)) : null,
            });
          }
        });
        setPhase({ kind: "ready", version, countdown: RESTART_DELAY_S });
      } catch (e) {
        // 오프라인 등으로 확인에 실패해도 앱 사용에는 지장 없도록 조용히 넘어간다
        console.warn("업데이트 확인 실패:", e);
      }
    })();
  }, []);

  // 다운로드 완료 후 카운트다운 → 자동 설치
  useEffect(() => {
    if (phase.kind !== "ready" || phase.countdown === null) return;
    if (phase.countdown <= 0) {
      void install();
      return;
    }
    const t = window.setTimeout(
      () => setPhase((p) => (p.kind === "ready" && p.countdown !== null ? { ...p, countdown: p.countdown - 1 } : p)),
      1000,
    );
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const install = async () => {
    const update = updateRef.current;
    if (!update) return;
    setPhase({ kind: "installing", version: update.version });
    try {
      await beforeInstall(); // 편집 중인 문서 저장
      await update.install(); // Windows: 여기서 설치 프로그램이 실행되며 앱이 종료됨
      await relaunch();
    } catch (e) {
      setPhase({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };

  if (phase.kind === "idle") return null;

  return (
    <div className="update-banner" role="status">
      {phase.kind === "downloading" && (
        <>
          <Download size={15} className="update-icon" />
          <span>
            새 버전 {phase.version} 받는 중{phase.percent !== null ? ` · ${phase.percent}%` : "…"}
          </span>
          {phase.percent !== null && (
            <span className="update-bar">
              <span style={{ width: `${phase.percent}%` }} />
            </span>
          )}
        </>
      )}

      {phase.kind === "ready" && (
        <>
          <RotateCw size={15} className="update-icon" />
          <span>
            {phase.version} 준비 완료
            {phase.countdown !== null && ` · ${phase.countdown}초 뒤 다시 시작`}
          </span>
          <button className="primary small" onClick={() => void install()}>
            지금 다시 시작
          </button>
          {phase.countdown !== null && (
            <button className="ghost small" onClick={() => setPhase({ ...phase, countdown: null })}>
              나중에
            </button>
          )}
        </>
      )}

      {phase.kind === "installing" && <span>{phase.version} 설치 중… 잠시 후 다시 열립니다</span>}

      {phase.kind === "error" && (
        <>
          <span>업데이트 실패: {phase.message}</span>
          <button className="icon-btn sm" onClick={() => setPhase({ kind: "idle" })} aria-label="닫기">
            <X size={14} />
          </button>
        </>
      )}
    </div>
  );
}
