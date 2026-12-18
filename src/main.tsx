import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";

// Tauri 앱 창 안에서만 Rust 명령(invoke)을 쓸 수 있음
const inTauri = "__TAURI_INTERNALS__" in window;

createRoot(document.getElementById("root")!).render(
  inTauri ? (
    <StrictMode>
      <App />
    </StrictMode>
  ) : (
    <div className="boot muted">
      이 화면은 브라우저가 아니라 myPersonalDoc 앱 창에서 열어야 합니다. (npm run tauri dev)
    </div>
  ),
);
