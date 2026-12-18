//! 앱 자체 설정 (마지막으로 연 워크스페이스, 최근 목록).
//! 문서 데이터와 분리하여 OS의 앱 설정 폴더에 저장한다.
//! (Windows: %APPDATA%\com.davidleeeee.mypersonaldoc\config.json)

use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

const CONFIG_FILE: &str = "config.json";
const MAX_RECENT: usize = 8;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppConfig {
    /// 마지막으로 연 워크스페이스 폴더
    pub workspace: Option<String>,
    /// 최근에 연 워크스페이스 폴더들 (최신순)
    pub recent: Vec<String>,
}

impl AppConfig {
    pub fn load(dir: &PathBuf) -> Self {
        fs::read_to_string(dir.join(CONFIG_FILE))
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, dir: &PathBuf) -> std::io::Result<()> {
        fs::create_dir_all(dir)?;
        let body = serde_json::to_string_pretty(self).unwrap_or_default();
        fs::write(dir.join(CONFIG_FILE), body)
    }

    pub fn set_workspace(&mut self, path: &str) {
        self.workspace = Some(path.to_string());
        self.recent.retain(|p| p != path);
        self.recent.insert(0, path.to_string());
        self.recent.truncate(MAX_RECENT);
    }

    pub fn forget(&mut self, path: &str) {
        self.recent.retain(|p| p != path);
        if self.workspace.as_deref() == Some(path) {
            self.workspace = None;
        }
    }
}
