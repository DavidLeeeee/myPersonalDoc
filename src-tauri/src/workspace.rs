//! 워크스페이스(사용자가 선택한 폴더) 안의 문서 구조를 다루는 핵심 로직.
//!
//! 폴더 규칙:
//! ```text
//! [선택 폴더]/
//!   .mypersonaldoc/           앱 메타데이터 (workspace.json, trash/)
//!   [Topic]/                  사용자가 만든 주제(대분류)
//!     [YYYY-MM]/              문서 생성 월 (자동)
//!       [YYYY-MM-DD]/         문서 생성 일 (자동)
//!         [제목].md           문서
//! ```
//!
//! 모든 경로는 워크스페이스 루트 기준 상대 경로("Topic/2026-12/2026-12-18/제목.md")로
//! 프론트엔드와 주고받으며, 위 규칙에 맞지 않는 경로는 거부한다(경로 탈출 방지).
//! 이 모듈은 Tauri에 의존하지 않으므로 단위 테스트가 가능하다.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use chrono::{Local, NaiveDate};
use serde::{Serialize, Serializer};

/// 앱 메타데이터 폴더 이름 (워크스페이스 루트 바로 아래)
pub const META_DIR: &str = ".mypersonaldoc";
/// 삭제된 문서가 이동되는 폴더 (META_DIR 아래)
pub const TRASH_DIR: &str = "trash";
/// 워크스페이스 표식 파일 (META_DIR 아래)
pub const WORKSPACE_FILE: &str = "workspace.json";
/// 월 폴더 형식: 2026-12
pub const MONTH_FMT: &str = "%Y-%m";
/// 일 폴더 형식: 2026-12-18
pub const DAY_FMT: &str = "%Y-%m-%d";
/// 문서 확장자
pub const DOC_EXT: &str = "md";

const MAX_NAME_CHARS: usize = 100;
const MAX_SEARCH_FILE_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, thiserror::Error)]
pub enum DocError {
    #[error("파일 시스템 오류: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Invalid(String),
    #[error("이미 존재합니다: {0}")]
    AlreadyExists(String),
    #[error("찾을 수 없습니다: {0}")]
    NotFound(String),
    #[error("열려 있는 워크스페이스가 없습니다")]
    NoWorkspace,
}

// 프론트엔드에는 사람이 읽을 수 있는 메시지 문자열로 전달
impl Serialize for DocError {
    fn serialize<S: Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

pub type Result<T> = std::result::Result<T, DocError>;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TopicInfo {
    pub name: String,
    pub doc_count: usize,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DocMeta {
    /// 루트 기준 상대 경로, 구분자는 항상 '/'
    pub path: String,
    pub topic: String,
    pub title: String,
    /// 문서가 속한 날짜 (YYYY-MM-DD)
    pub date: String,
    /// 마지막 수정 시각 (Unix epoch ms)
    pub modified: i64,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub doc: DocMeta,
    pub title_match: bool,
    pub snippet: Option<String>,
}

/// 문서 상대 경로를 분해한 결과
#[derive(Debug, Clone, PartialEq)]
struct DocPath {
    topic: String,
    month: String,
    day: String,
    file: String,
}

impl DocPath {
    fn rel(&self) -> String {
        format!("{}/{}/{}/{}", self.topic, self.month, self.day, self.file)
    }
}

pub struct Workspace {
    root: PathBuf,
}

impl Workspace {
    /// 폴더를 워크스페이스로 연다. 메타데이터 폴더가 없으면 만든다.
    pub fn open(root: impl AsRef<Path>) -> Result<Self> {
        let root = root.as_ref();
        if !root.is_dir() {
            return Err(DocError::NotFound(root.display().to_string()));
        }
        let ws = Workspace {
            root: root.to_path_buf(),
        };
        ws.ensure_meta()?;
        Ok(ws)
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    fn ensure_meta(&self) -> Result<()> {
        let meta = self.root.join(META_DIR);
        fs::create_dir_all(&meta)?;
        let marker = meta.join(WORKSPACE_FILE);
        if !marker.exists() {
            let body = serde_json::json!({
                "app": "myPersonalDoc",
                "formatVersion": 1,
                "layout": "{topic}/{YYYY-MM}/{YYYY-MM-DD}/{title}.md",
                "createdAt": Local::now().to_rfc3339(),
            });
            fs::write(marker, serde_json::to_string_pretty(&body).unwrap_or_default())?;
        }
        Ok(())
    }

    // ───────────────────────── 주제(Topic) ─────────────────────────

    pub fn list_topics(&self) -> Result<Vec<TopicInfo>> {
        let mut topics = Vec::new();
        for entry in fs::read_dir(&self.root)? {
            let entry = entry?;
            if !entry.file_type()?.is_dir() {
                continue;
            }
            let Some(name) = entry.file_name().to_str().map(str::to_owned) else {
                continue;
            };
            if validate_name(&name).is_err() {
                continue; // .mypersonaldoc, .git 등 숨김/규칙 외 폴더는 무시
            }
            let doc_count = self.collect_docs(&name)?.len();
            topics.push(TopicInfo { name, doc_count });
        }
        topics.sort_by_key(|t| t.name.to_lowercase());
        Ok(topics)
    }

    pub fn create_topic(&self, name: &str) -> Result<TopicInfo> {
        let name = validate_name(name)?;
        let dir = self.root.join(&name);
        if dir.exists() {
            return Err(DocError::AlreadyExists(name));
        }
        fs::create_dir(&dir)?;
        Ok(TopicInfo { name, doc_count: 0 })
    }

    pub fn rename_topic(&self, old: &str, new: &str) -> Result<TopicInfo> {
        let old = validate_name(old)?;
        let new = validate_name(new)?;
        let from = self.root.join(&old);
        if !from.is_dir() {
            return Err(DocError::NotFound(old));
        }
        if old != new {
            // 대소문자만 바뀌는 경우(Windows)는 존재 검사 생략
            if old.to_lowercase() != new.to_lowercase() && self.root.join(&new).exists() {
                return Err(DocError::AlreadyExists(new));
            }
            fs::rename(&from, self.root.join(&new))?;
        }
        let doc_count = self.collect_docs(&new)?.len();
        Ok(TopicInfo {
            name: new,
            doc_count,
        })
    }

    // ───────────────────────── 문서 ─────────────────────────

    /// 주제 안의 모든 문서를 최신 날짜 순으로 반환
    pub fn list_documents(&self, topic: &str) -> Result<Vec<DocMeta>> {
        let topic = validate_name(topic)?;
        if !self.root.join(&topic).is_dir() {
            return Err(DocError::NotFound(topic));
        }
        let mut docs = self.collect_docs(&topic)?;
        sort_docs(&mut docs);
        Ok(docs)
    }

    /// 모든 주제의 문서 (링크 삽입, 검색용)
    pub fn list_all_documents(&self) -> Result<Vec<DocMeta>> {
        let mut docs = Vec::new();
        for t in self.list_topics()? {
            docs.extend(self.collect_docs(&t.name)?);
        }
        sort_docs(&mut docs);
        Ok(docs)
    }

    /// 새 문서를 만든다. 날짜에 따라 [Topic]/[YYYY-MM]/[YYYY-MM-DD]/ 에 자동 배치된다.
    pub fn create_document(&self, topic: &str, title: &str, date: NaiveDate) -> Result<DocMeta> {
        let topic = validate_name(topic)?;
        let title = validate_name(title)?;
        if !self.root.join(&topic).is_dir() {
            return Err(DocError::NotFound(topic));
        }
        let month = date.format(MONTH_FMT).to_string();
        let day = date.format(DAY_FMT).to_string();
        let dir = self.root.join(&topic).join(&month).join(&day);
        fs::create_dir_all(&dir)?;

        // 같은 날 같은 제목이 있으면 "제목 (2)", "제목 (3)" ...
        let mut stem = title.clone();
        let mut n = 2;
        while dir.join(format!("{stem}.{DOC_EXT}")).exists() {
            stem = format!("{title} ({n})");
            n += 1;
        }
        let file = format!("{stem}.{DOC_EXT}");
        let path = dir.join(&file);
        fs::write(&path, format!("# {stem}\n\n"))?;

        let dp = DocPath {
            topic,
            month,
            day,
            file,
        };
        self.meta_for(&dp)
    }

    pub fn read_document(&self, rel: &str) -> Result<String> {
        let dp = parse_doc_path(rel)?;
        let path = self.abs(&dp);
        if !path.is_file() {
            return Err(DocError::NotFound(dp.rel()));
        }
        Ok(fs::read_to_string(path)?)
    }

    /// 기존 문서를 저장한다. 임시 파일에 쓴 뒤 교체하여 저장 중 손상을 방지한다.
    pub fn save_document(&self, rel: &str, content: &str) -> Result<DocMeta> {
        let dp = parse_doc_path(rel)?;
        let path = self.abs(&dp);
        if !path.is_file() {
            return Err(DocError::NotFound(dp.rel()));
        }
        let tmp = path.with_file_name(format!(".{}.tmp", dp.file));
        fs::write(&tmp, content)?;
        if let Err(e) = fs::rename(&tmp, &path) {
            let _ = fs::remove_file(&tmp);
            return Err(e.into());
        }
        self.meta_for(&dp)
    }

    /// 문서 제목(파일 이름)을 바꾼다. 날짜 폴더는 유지된다.
    pub fn rename_document(&self, rel: &str, new_title: &str) -> Result<DocMeta> {
        let dp = parse_doc_path(rel)?;
        let new_title = validate_name(new_title)?;
        let from = self.abs(&dp);
        if !from.is_file() {
            return Err(DocError::NotFound(dp.rel()));
        }
        let new_file = format!("{new_title}.{DOC_EXT}");
        let new_dp = DocPath {
            file: new_file.clone(),
            ..dp.clone()
        };
        if new_file != dp.file {
            let to = self.abs(&new_dp);
            if new_file.to_lowercase() != dp.file.to_lowercase() && to.exists() {
                return Err(DocError::AlreadyExists(new_dp.rel()));
            }
            fs::rename(&from, &to)?;
        }
        self.meta_for(&new_dp)
    }

    /// 문서를 바로 지우지 않고 .mypersonaldoc/trash 로 옮긴다.
    pub fn delete_document(&self, rel: &str) -> Result<()> {
        let dp = parse_doc_path(rel)?;
        let path = self.abs(&dp);
        if !path.is_file() {
            return Err(DocError::NotFound(dp.rel()));
        }
        let trash = self.root.join(META_DIR).join(TRASH_DIR);
        fs::create_dir_all(&trash)?;
        let stamp = Local::now().format("%Y%m%d-%H%M%S");
        let target = trash.join(format!("{stamp}__{}__{}__{}", dp.topic, dp.day, dp.file));
        fs::rename(&path, target)?;

        // 비어 버린 날짜/월 폴더 정리 (비어 있지 않으면 remove_dir이 실패하므로 안전)
        let day_dir = self.root.join(&dp.topic).join(&dp.month).join(&dp.day);
        if fs::remove_dir(&day_dir).is_ok() {
            let _ = fs::remove_dir(day_dir.parent().unwrap_or(&day_dir));
        }
        Ok(())
    }

    /// 제목과 본문에서 대소문자 구분 없이 검색
    pub fn search(&self, query: &str, limit: usize) -> Result<Vec<SearchHit>> {
        let q = query.trim().to_lowercase();
        if q.is_empty() {
            return Ok(Vec::new());
        }
        let mut hits = Vec::new();
        for doc in self.list_all_documents()? {
            let title_match = doc.title.to_lowercase().contains(&q)
                || doc.topic.to_lowercase().contains(&q);
            let mut snippet = None;
            if doc.size <= MAX_SEARCH_FILE_BYTES {
                if let Ok(dp) = parse_doc_path(&doc.path) {
                    if let Ok(text) = fs::read_to_string(self.abs(&dp)) {
                        snippet = make_snippet(&text, &q);
                    }
                }
            }
            if title_match || snippet.is_some() {
                hits.push(SearchHit {
                    doc,
                    title_match,
                    snippet,
                });
                if hits.len() >= limit {
                    break;
                }
            }
        }
        // 제목 일치를 먼저
        hits.sort_by_key(|h| !h.title_match);
        Ok(hits)
    }

    // ───────────────────────── 내부 도우미 ─────────────────────────

    fn abs(&self, dp: &DocPath) -> PathBuf {
        self.root
            .join(&dp.topic)
            .join(&dp.month)
            .join(&dp.day)
            .join(&dp.file)
    }

    fn meta_for(&self, dp: &DocPath) -> Result<DocMeta> {
        let md = fs::metadata(self.abs(dp))?;
        Ok(DocMeta {
            path: dp.rel(),
            topic: dp.topic.clone(),
            title: file_stem(&dp.file).to_string(),
            date: dp.day.clone(),
            modified: modified_ms(&md),
            size: md.len(),
        })
    }

    /// 규칙에 맞는 폴더/파일만 수집한다. 규칙 외 파일은 조용히 무시.
    fn collect_docs(&self, topic: &str) -> Result<Vec<DocMeta>> {
        let mut docs = Vec::new();
        let topic_dir = self.root.join(topic);
        for month in read_dir_names(&topic_dir, true)? {
            if NaiveDate::parse_from_str(&format!("{month}-01"), DAY_FMT).is_err()
                || month.len() != 7
            {
                continue;
            }
            let month_dir = topic_dir.join(&month);
            for day in read_dir_names(&month_dir, true)? {
                if !is_valid_day(&day, &month) {
                    continue;
                }
                let day_dir = month_dir.join(&day);
                for file in read_dir_names(&day_dir, false)? {
                    let dp = DocPath {
                        topic: topic.to_string(),
                        month: month.clone(),
                        day: day.clone(),
                        file,
                    };
                    if parse_doc_path(&dp.rel()).is_ok() {
                        if let Ok(meta) = self.meta_for(&dp) {
                            docs.push(meta);
                        }
                    }
                }
            }
        }
        Ok(docs)
    }
}

// ───────────────────────── 자유 함수 ─────────────────────────

/// 주제 이름/문서 제목 검증. Windows에서도 안전한 파일 이름만 허용한다.
pub fn validate_name(raw: &str) -> Result<String> {
    let name = raw.trim();
    if name.is_empty() {
        return Err(DocError::Invalid("이름이 비어 있습니다".into()));
    }
    if name.chars().count() > MAX_NAME_CHARS {
        return Err(DocError::Invalid(format!(
            "이름은 {MAX_NAME_CHARS}자 이하여야 합니다"
        )));
    }
    if let Some(c) = name
        .chars()
        .find(|c| matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || c.is_control())
    {
        return Err(DocError::Invalid(format!(
            "사용할 수 없는 문자가 있습니다: '{c}'  (\\ / : * ? \" < > | 사용 불가)"
        )));
    }
    if name.starts_with('.') {
        return Err(DocError::Invalid("'.'으로 시작하는 이름은 사용할 수 없습니다".into()));
    }
    if name.ends_with('.') {
        return Err(DocError::Invalid("'.'으로 끝나는 이름은 사용할 수 없습니다".into()));
    }
    let base = name.split('.').next().unwrap_or("").to_uppercase();
    const RESERVED: [&str; 4] = ["CON", "PRN", "AUX", "NUL"];
    let reserved = RESERVED.contains(&base.as_str())
        || ((base.starts_with("COM") || base.starts_with("LPT"))
            && base.len() == 4
            && base.as_bytes()[3].is_ascii_digit());
    if reserved {
        return Err(DocError::Invalid(format!(
            "Windows 예약어는 이름으로 쓸 수 없습니다: {name}"
        )));
    }
    Ok(name.to_string())
}

/// "Topic/YYYY-MM/YYYY-MM-DD/제목.md" 형식만 허용한다. ("\\" 구분자도 허용)
fn parse_doc_path(rel: &str) -> Result<DocPath> {
    let normalized = rel.replace('\\', "/");
    let parts: Vec<&str> = normalized.split('/').collect();
    let bad = || DocError::Invalid(format!("올바른 문서 경로가 아닙니다: {rel}"));
    if parts.len() != 4 {
        return Err(bad());
    }
    let (topic, month, day, file) = (parts[0], parts[1], parts[2], parts[3]);
    validate_name(topic).map_err(|_| bad())?;
    if topic != topic.trim() || month.len() != 7 || !is_valid_day(day, month) {
        return Err(bad());
    }
    let stem = file
        .strip_suffix(&format!(".{DOC_EXT}"))
        .ok_or_else(bad)?;
    if validate_name(stem).is_err() || stem != stem.trim() {
        return Err(bad());
    }
    Ok(DocPath {
        topic: topic.to_string(),
        month: month.to_string(),
        day: day.to_string(),
        file: file.to_string(),
    })
}

fn is_valid_day(day: &str, month: &str) -> bool {
    day.len() == 10
        && day.starts_with(month)
        && NaiveDate::parse_from_str(day, DAY_FMT).is_ok()
}

fn file_stem(file: &str) -> &str {
    file.strip_suffix(&format!(".{DOC_EXT}")).unwrap_or(file)
}

fn read_dir_names(dir: &Path, dirs: bool) -> Result<Vec<String>> {
    let mut out = Vec::new();
    if !dir.is_dir() {
        return Ok(out);
    }
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let ft = entry.file_type()?;
        if (dirs && ft.is_dir()) || (!dirs && ft.is_file()) {
            if let Some(n) = entry.file_name().to_str() {
                out.push(n.to_string());
            }
        }
    }
    Ok(out)
}

fn modified_ms(md: &fs::Metadata) -> i64 {
    md.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn sort_docs(docs: &mut [DocMeta]) {
    docs.sort_by(|a, b| {
        b.date
            .cmp(&a.date)
            .then(b.modified.cmp(&a.modified))
            .then(a.title.cmp(&b.title))
    });
}

/// 검색어 주변 문맥을 한 줄로 잘라 돌려준다 (문자 단위, 한글 안전)
fn make_snippet(text: &str, q_lower: &str) -> Option<String> {
    const CTX: usize = 40;
    let chars: Vec<char> = text.chars().collect();
    let lower: Vec<char> = text.to_lowercase().chars().collect();
    // 소문자 변환으로 길이가 달라지는 드문 문자가 있으면 위치 계산을 건너뛴다
    if lower.len() != chars.len() {
        return text
            .to_lowercase()
            .contains(q_lower)
            .then(|| chars.iter().take(CTX * 2).collect::<String>());
    }
    let q: Vec<char> = q_lower.chars().collect();
    let pos = lower.windows(q.len()).position(|w| w == q.as_slice())?;
    let start = pos.saturating_sub(CTX);
    let end = (pos + q.len() + CTX).min(chars.len());
    let mut s: String = chars[start..end]
        .iter()
        .map(|c| if c.is_whitespace() { ' ' } else { *c })
        .collect();
    if start > 0 {
        s.insert(0, '…');
    }
    if end < chars.len() {
        s.push('…');
    }
    Some(s)
}

// ───────────────────────── 테스트 ─────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    fn ws() -> (tempfile::TempDir, Workspace) {
        let dir = tempfile::tempdir().unwrap();
        let ws = Workspace::open(dir.path()).unwrap();
        (dir, ws)
    }

    fn d(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, DAY_FMT).unwrap()
    }

    #[test]
    fn open_creates_meta() {
        let (dir, _ws) = ws();
        assert!(dir.path().join(META_DIR).join(WORKSPACE_FILE).is_file());
    }

    #[test]
    fn topic_lifecycle() {
        let (_dir, ws) = ws();
        ws.create_topic("업무 일지").unwrap();
        ws.create_topic("Rust").unwrap();
        assert!(matches!(ws.create_topic("Rust"), Err(DocError::AlreadyExists(_))));
        let names: Vec<_> = ws.list_topics().unwrap().into_iter().map(|t| t.name).collect();
        assert_eq!(names, vec!["Rust", "업무 일지"]); // 메타 폴더는 제외
        ws.rename_topic("Rust", "rust-study").unwrap();
        assert!(ws.list_topics().unwrap().iter().any(|t| t.name == "rust-study"));
    }

    #[test]
    fn document_is_placed_by_date() {
        let (dir, ws) = ws();
        ws.create_topic("일기").unwrap();
        let doc = ws.create_document("일기", "첫 문서", d("2026-12-18")).unwrap();
        assert_eq!(doc.path, "일기/2026-12/2026-12-18/첫 문서.md");
        assert_eq!(doc.date, "2026-12-18");
        assert!(dir.path().join("일기/2026-12/2026-12-18/첫 문서.md").is_file());

        let dup = ws.create_document("일기", "첫 문서", d("2026-12-18")).unwrap();
        assert_eq!(dup.title, "첫 문서 (2)");

        ws.create_document("일기", "예전 문서", d("2025-01-02")).unwrap();
        let docs = ws.list_documents("일기").unwrap();
        assert_eq!(docs.len(), 3);
        assert_eq!(docs.last().unwrap().date, "2025-01-02"); // 최신순
    }

    #[test]
    fn read_save_rename_delete() {
        let (dir, ws) = ws();
        ws.create_topic("메모").unwrap();
        let doc = ws.create_document("메모", "a", d("2026-12-18")).unwrap();
        assert_eq!(ws.read_document(&doc.path).unwrap(), "# a\n\n");
        ws.save_document(&doc.path, "# 안녕\n[링크](https://example.com)").unwrap();
        assert!(ws.read_document(&doc.path).unwrap().contains("링크"));

        let renamed = ws.rename_document(&doc.path, "b").unwrap();
        assert_eq!(renamed.path, "메모/2026-12/2026-12-18/b.md");
        assert!(ws.read_document(&doc.path).is_err());

        ws.delete_document(&renamed.path).unwrap();
        assert!(ws.list_documents("메모").unwrap().is_empty());
        assert!(!dir.path().join("메모/2026-12").exists()); // 빈 폴더 정리
        let trash = dir.path().join(META_DIR).join(TRASH_DIR);
        assert_eq!(fs::read_dir(trash).unwrap().count(), 1);
    }

    #[test]
    fn rejects_bad_paths_and_names() {
        let (_dir, ws) = ws();
        for p in [
            "../x/2026-12/2026-12-18/a.md",
            "t/2026-12/2026-12-18/../../a.md",
            "t/2026-12/2026-11-18/a.md",
            "t/2026-12/2026-12-18/a.txt",
            "/etc/passwd",
            "t/2026-13/2026-13-01/a.md",
            ".mypersonaldoc/2026-12/2026-12-18/a.md",
        ] {
            assert!(ws.read_document(p).is_err(), "should reject {p}");
        }
        for n in ["", "  ", "a/b", "a\\b", ".hidden", "CON", "com1", "a?", "end."] {
            assert!(validate_name(n).is_err(), "should reject {n:?}");
        }
        assert!(validate_name("  정상 이름 (1) ").is_ok());
    }

    #[test]
    fn ignores_foreign_files() {
        let (dir, ws) = ws();
        ws.create_topic("t").unwrap();
        fs::create_dir_all(dir.path().join("t/random")).unwrap();
        fs::write(dir.path().join("t/notes.md"), "x").unwrap();
        fs::create_dir_all(dir.path().join("t/2026-12/2026-12-18")).unwrap();
        fs::write(dir.path().join("t/2026-12/2026-12-18/img.png"), "x").unwrap();
        assert!(ws.list_documents("t").unwrap().is_empty());
    }

    #[test]
    fn search_finds_title_and_body() {
        let (_dir, ws) = ws();
        ws.create_topic("t").unwrap();
        let a = ws.create_document("t", "Tauri 정리", d("2026-12-18")).unwrap();
        let b = ws.create_document("t", "기타", d("2026-12-17")).unwrap();
        ws.save_document(&b.path, "본문에 tauri 라는 단어가 있다").unwrap();
        let hits = ws.search("TAURI", 10).unwrap();
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].doc.path, a.path); // 제목 일치 우선
        assert!(hits[1].snippet.as_deref().unwrap().contains("tauri"));
    }
}
