//! Tauri 명령(command) 정의. 실제 파일 로직은 workspace.rs 에 있다.

mod config;
pub mod workspace;

use std::path::PathBuf;
use std::sync::Mutex;

use chrono::Local;
use serde::Serialize;
use tauri::{Manager, State};

use config::AppConfig;
use workspace::{DocError, DocMeta, Result, SearchHit, TopicInfo, Workspace};

/// 현재 열린 워크스페이스 루트
#[derive(Default)]
struct AppState {
    root: Mutex<Option<PathBuf>>,
}

impl AppState {
    fn workspace(&self) -> Result<Workspace> {
        let root = self
            .root
            .lock()
            .map_err(|_| DocError::Invalid("상태 잠금 실패".into()))?
            .clone()
            .ok_or(DocError::NoWorkspace)?;
        Workspace::open(root)
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceInfo {
    root: String,
    topics: Vec<TopicInfo>,
}

fn config_dir(app: &tauri::AppHandle) -> Result<PathBuf> {
    app.path()
        .app_config_dir()
        .map_err(|e| DocError::Invalid(format!("설정 폴더를 찾을 수 없습니다: {e}")))
}

// ───────────────────────── 앱 설정 / 워크스페이스 ─────────────────────────

#[tauri::command]
fn get_app_config(app: tauri::AppHandle) -> Result<AppConfig> {
    Ok(AppConfig::load(&config_dir(&app)?))
}

#[tauri::command]
fn open_workspace(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<WorkspaceInfo> {
    let dir = config_dir(&app)?;
    let mut cfg = AppConfig::load(&dir);
    let ws = match Workspace::open(&path) {
        Ok(ws) => ws,
        Err(e) => {
            // 사라진 폴더는 최근 목록에서 제거
            cfg.forget(&path);
            let _ = cfg.save(&dir);
            return Err(e);
        }
    };
    // 예전 워크스페이스 단위 즐겨찾기 → 주제별 topic.json 으로 이전 (실패해도 열기는 계속)
    let _ = ws.migrate_legacy_favorites();
    let topics = ws.list_topics()?;
    *state.root.lock().unwrap() = Some(ws.root().to_path_buf());
    cfg.set_workspace(&path);
    cfg.save(&dir)?;
    Ok(WorkspaceInfo { root: path, topics })
}

#[tauri::command]
fn close_workspace(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<()> {
    *state.root.lock().unwrap() = None;
    let dir = config_dir(&app)?;
    let mut cfg = AppConfig::load(&dir);
    cfg.workspace = None;
    cfg.save(&dir)?;
    Ok(())
}

// ───────────────────────── 주제 ─────────────────────────

#[tauri::command]
fn list_topics(state: State<'_, AppState>) -> Result<Vec<TopicInfo>> {
    state.workspace()?.list_topics()
}

#[tauri::command]
fn create_topic(state: State<'_, AppState>, name: String) -> Result<TopicInfo> {
    state.workspace()?.create_topic(&name)
}

#[tauri::command]
fn rename_topic(state: State<'_, AppState>, old: String, new: String) -> Result<TopicInfo> {
    state.workspace()?.rename_topic(&old, &new)
}

// ───────────────────────── 문서 ─────────────────────────

#[tauri::command]
fn list_documents(state: State<'_, AppState>, topic: String) -> Result<Vec<DocMeta>> {
    state.workspace()?.list_documents(&topic)
}

#[tauri::command]
fn list_all_documents(state: State<'_, AppState>) -> Result<Vec<DocMeta>> {
    state.workspace()?.list_all_documents()
}

#[tauri::command]
fn create_document(state: State<'_, AppState>, topic: String, title: String) -> Result<DocMeta> {
    // 생성일(로컬 날짜) 기준으로 자동 분류
    state
        .workspace()?
        .create_document(&topic, &title, Local::now().date_naive())
}

#[tauri::command]
fn read_document(state: State<'_, AppState>, path: String) -> Result<String> {
    state.workspace()?.read_document(&path)
}

#[tauri::command]
fn save_document(state: State<'_, AppState>, path: String, content: String) -> Result<DocMeta> {
    state.workspace()?.save_document(&path, &content)
}

#[tauri::command]
fn rename_document(state: State<'_, AppState>, path: String, title: String) -> Result<DocMeta> {
    state.workspace()?.rename_document(&path, &title)
}

#[tauri::command]
fn delete_document(state: State<'_, AppState>, path: String) -> Result<()> {
    state.workspace()?.delete_document(&path)
}

#[tauri::command]
fn list_favorites(state: State<'_, AppState>, topic: String) -> Result<Vec<DocMeta>> {
    state.workspace()?.list_favorites(&topic)
}

#[tauri::command]
fn set_favorite(state: State<'_, AppState>, path: String, on: bool) -> Result<Vec<DocMeta>> {
    state.workspace()?.set_favorite(&path, on)
}

#[tauri::command]
fn search_documents(state: State<'_, AppState>, query: String) -> Result<Vec<SearchHit>> {
    state.workspace()?.search(&query, 200)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            // 자동 업데이트: 시작할 때 프론트엔드(src/updater.ts)가 GitHub Releases 의 latest.json 을 확인
            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;
            Ok(())
        })
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            get_app_config,
            open_workspace,
            close_workspace,
            list_topics,
            create_topic,
            rename_topic,
            list_documents,
            list_all_documents,
            create_document,
            read_document,
            save_document,
            rename_document,
            delete_document,
            search_documents,
            list_favorites,
            set_favorite,
        ])
        .run(tauri::generate_context!())
        .expect("myPersonalDoc 실행 중 오류");
}
