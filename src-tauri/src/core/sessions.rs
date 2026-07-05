use crate::core::models::{
    CoreError, RecentSessionItem, SessionDetailPayload, SessionPreviewEntry,
};
use serde_json::Value;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const MAX_FILES_SCAN: usize = 4000;
const MAX_DEPTH: usize = 8;
const MAX_TITLE_LEN: usize = 80;
const MAX_HEAD_BYTES: usize = 64 * 1024;
const MAX_LINES_SCAN: usize = 80;
const MAX_DETAIL_BYTES: usize = 256 * 1024;
const MAX_PREVIEW_ENTRIES: usize = 28;
const MAX_PREVIEW_TEXT_LEN: usize = 700;

/// Scan the Codex sessions directory for the most recently modified session
/// rollout files. Returns `(items, total_found)`.
///
/// Codex nests sessions by date (`sessions/YYYY/MM/DD/rollout-*.jsonl`), so the
/// walk is recursive but depth- and count-bounded to stay cheap on huge trees.
/// No SQLite dependency is used; we rely on the on-disk rollout files, which is
/// robust and dependency-free.
pub fn load_recent_sessions(
    sessions_dir: &Path,
    limit: usize,
) -> Result<(Vec<RecentSessionItem>, usize), CoreError> {
    if !sessions_dir.exists() {
        return Ok((Vec::new(), 0));
    }

    let mut files: Vec<(PathBuf, i64, i64)> = Vec::new();
    collect_session_files(sessions_dir, 0, &mut files);
    let total = files.len();

    // Most recent first.
    files.sort_by(|a, b| b.1.cmp(&a.1));
    files.truncate(limit);

    let items = files
        .into_iter()
        .map(|(path, updated_at, size_bytes)| {
            let title = derive_title(&path)
                .filter(|t| !t.trim().is_empty())
                .unwrap_or_else(|| fallback_title(&path));
            let id = path
                .file_stem()
                .and_then(|s| s.to_str())
                .map(str::to_string)
                .unwrap_or_else(|| path.display().to_string());
            RecentSessionItem {
                id,
                title,
                path: path.display().to_string(),
                updated_at,
                size_bytes,
            }
        })
        .collect();

    Ok((items, total))
}

pub fn load_session_detail(
    sessions_dir: &Path,
    session_path: &Path,
) -> Result<SessionDetailPayload, CoreError> {
    let root = sessions_dir.canonicalize().map_err(|_| {
        CoreError::NotFound(format!(
            "Sessions directory not found: {}",
            sessions_dir.display()
        ))
    })?;
    let path = session_path.canonicalize().map_err(|_| {
        CoreError::NotFound(format!(
            "Session file not found: {}",
            session_path.display()
        ))
    })?;

    if !path.starts_with(&root) || !is_session_file(&path) {
        return Err(CoreError::InvalidData(
            "Session file must be inside the Codex sessions directory.".into(),
        ));
    }

    let meta = fs::metadata(&path)?;
    if !meta.is_file() {
        return Err(CoreError::InvalidData("Session path is not a file.".into()));
    }

    let updated_at = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let raw = read_head(&path, MAX_DETAIL_BYTES).unwrap_or_default();
    let mut entries = Vec::new();
    let mut cwd: Option<String> = None;

    for (index, line) in raw.lines().enumerate() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let Ok(value) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        if cwd.is_none() {
            cwd = find_cwd(&value);
        }
        let Some((role, text)) = find_message_preview(&value) else {
            continue;
        };
        let text = clean_preview_text(&text);
        if text.is_empty() || looks_like_injected_context(&text) {
            continue;
        }
        entries.push(SessionPreviewEntry {
            role,
            text,
            line: (index + 1) as i32,
        });
        if entries.len() >= MAX_PREVIEW_ENTRIES {
            break;
        }
    }

    let title = derive_title(&path)
        .filter(|t| !t.trim().is_empty())
        .unwrap_or_else(|| fallback_title(&path));
    let id = path
        .file_stem()
        .and_then(|s| s.to_str())
        .map(str::to_string)
        .unwrap_or_else(|| path.display().to_string());

    Ok(SessionDetailPayload {
        id,
        title,
        path: path.display().to_string(),
        sessions_dir: root.display().to_string(),
        updated_at,
        size_bytes: meta.len() as i64,
        cwd,
        entries,
        truncated: meta.len() as usize > MAX_DETAIL_BYTES,
    })
}

fn collect_session_files(dir: &Path, depth: usize, out: &mut Vec<(PathBuf, i64, i64)>) {
    if depth > MAX_DEPTH || out.len() >= MAX_FILES_SCAN {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= MAX_FILES_SCAN {
            return;
        }
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_dir() {
            collect_session_files(&path, depth + 1, out);
        } else if is_session_file(&path) {
            let updated_at = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0);
            out.push((path, updated_at, meta.len() as i64));
        }
    }
}

fn is_session_file(path: &Path) -> bool {
    matches!(
        path.extension().and_then(|e| e.to_str()),
        Some("jsonl") | Some("json")
    )
}

fn fallback_title(path: &Path) -> String {
    path.file_stem()
        .and_then(|s| s.to_str())
        .map(str::to_string)
        .unwrap_or_else(|| "会话".to_string())
}

/// Best-effort title extraction. Codex rollout schemas vary across versions, so
/// this is deliberately tolerant: scan the first lines, take the first genuine
/// user message, and fall back to the working directory or file name.
fn derive_title(path: &Path) -> Option<String> {
    let content = read_head(path, MAX_HEAD_BYTES)?;
    let mut cwd_fallback: Option<String> = None;

    for line in content.lines().take(MAX_LINES_SCAN) {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let Ok(value) = serde_json::from_str::<Value>(line) else {
            continue;
        };

        if cwd_fallback.is_none() {
            cwd_fallback = find_cwd(&value);
        }

        if let Some(text) = find_user_text(&value) {
            let clean = clean_title(&text);
            if !clean.is_empty() && !looks_like_injected_context(&clean) {
                return Some(clean);
            }
        }
    }

    cwd_fallback.map(|cwd| format!("在 {cwd}"))
}

fn read_head(path: &Path, max: usize) -> Option<String> {
    let mut file = fs::File::open(path).ok()?;
    let mut buf = vec![0u8; max];
    let n = file.read(&mut buf).ok()?;
    buf.truncate(n);
    Some(String::from_utf8_lossy(&buf).into_owned())
}

/// Handles the common rollout shapes:
///   { payload: { role: "user", content: ... } }
///   { role: "user", content: ... }
///   { payload: { type: "user_message", message | text: "..." } }
fn find_user_text(value: &Value) -> Option<String> {
    let payload = value.get("payload").unwrap_or(value);
    let role = payload.get("role").and_then(Value::as_str);
    let ptype = payload.get("type").and_then(Value::as_str);

    if role != Some("user") && ptype != Some("user_message") {
        return None;
    }

    if let Some(text) = payload.get("content").and_then(extract_text_from_content) {
        return Some(text);
    }
    if let Some(text) = payload.get("message").and_then(Value::as_str) {
        return Some(text.to_string());
    }
    if let Some(text) = payload.get("text").and_then(Value::as_str) {
        return Some(text.to_string());
    }
    None
}

fn find_message_preview(value: &Value) -> Option<(String, String)> {
    let payload = value.get("payload").unwrap_or(value);
    let role = payload
        .get("role")
        .and_then(Value::as_str)
        .or_else(|| payload.get("author").and_then(Value::as_str))
        .or_else(|| role_from_type(payload.get("type").and_then(Value::as_str)))?;

    if !matches!(role, "user" | "assistant" | "system" | "tool") {
        return None;
    }

    let text = payload
        .get("content")
        .and_then(extract_text_from_content)
        .or_else(|| {
            payload
                .get("message")
                .and_then(Value::as_str)
                .map(str::to_string)
        })
        .or_else(|| {
            payload
                .get("text")
                .and_then(Value::as_str)
                .map(str::to_string)
        })
        .or_else(|| payload.get("output").and_then(extract_text_from_content))?;
    Some((role.to_string(), text))
}

fn role_from_type(value: Option<&str>) -> Option<&'static str> {
    match value? {
        "user_message" | "input" => Some("user"),
        "assistant_message" | "agent_message" | "output" => Some("assistant"),
        "system" | "system_message" => Some("system"),
        "tool" | "tool_result" | "function_call_output" => Some("tool"),
        _ => None,
    }
}

fn extract_text_from_content(content: &Value) -> Option<String> {
    match content {
        Value::String(s) if !s.trim().is_empty() => Some(s.clone()),
        Value::Array(items) => {
            for item in items {
                if let Some(s) = item.as_str() {
                    if !s.trim().is_empty() {
                        return Some(s.to_string());
                    }
                }
                if let Some(text) = item.get("text").and_then(Value::as_str) {
                    if !text.trim().is_empty() {
                        return Some(text.to_string());
                    }
                }
            }
            None
        }
        _ => None,
    }
}

fn find_cwd(value: &Value) -> Option<String> {
    let payload = value.get("payload").unwrap_or(value);
    let cwd = payload.get("cwd").and_then(Value::as_str)?;
    let base = Path::new(cwd)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(cwd);
    if base.trim().is_empty() {
        None
    } else {
        Some(base.to_string())
    }
}

fn clean_title(text: &str) -> String {
    let collapsed = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut out = String::new();
    for (i, ch) in collapsed.chars().enumerate() {
        if i >= MAX_TITLE_LEN {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}

fn clean_preview_text(text: &str) -> String {
    let collapsed = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut out = String::new();
    for (i, ch) in collapsed.chars().enumerate() {
        if i >= MAX_PREVIEW_TEXT_LEN {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}

/// Codex sometimes injects `<environment_context>` / `<user_instructions>`
/// blocks as the first "user" turn. Skip those so the title is the real prompt.
fn looks_like_injected_context(text: &str) -> bool {
    let t = text.trim_start();
    t.starts_with('<')
        || t.contains("<environment_context")
        || t.contains("<user_instructions")
        || t.contains("</")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn make_test_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "xiaoduo-cc-sessions-{label}-{}-{}",
            std::process::id(),
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_jsonl(path: &Path, values: &[serde_json::Value]) {
        let content = values
            .iter()
            .map(serde_json::Value::to_string)
            .collect::<Vec<_>>()
            .join("\n");
        std::fs::write(path, content).unwrap();
    }

    #[test]
    fn derives_title_from_user_string_content() {
        let dir = make_test_dir("string-content");
        let path = dir.join("rollout-string.jsonl");
        write_jsonl(
            &path,
            &[json!({
                "payload": {
                    "role": "user",
                    "content": "  帮我检查一下自动切换逻辑  "
                }
            })],
        );

        assert_eq!(
            derive_title(&path).as_deref(),
            Some("帮我检查一下自动切换逻辑")
        );

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn derives_title_from_user_array_content() {
        let dir = make_test_dir("array-content");
        let path = dir.join("rollout-array.jsonl");
        write_jsonl(
            &path,
            &[json!({
                "role": "user",
                "content": [
                    {"type": "input_text", "text": "继续完善总览页"},
                    {"type": "image", "url": "ignored"}
                ]
            })],
        );

        assert_eq!(derive_title(&path).as_deref(), Some("继续完善总览页"));

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn skips_injected_context_and_uses_next_user_prompt() {
        let dir = make_test_dir("skip-context");
        let path = dir.join("rollout-context.jsonl");
        write_jsonl(
            &path,
            &[
                json!({
                    "payload": {
                        "role": "user",
                        "content": "<environment_context><cwd>/tmp/project</cwd></environment_context>"
                    }
                }),
                json!({
                    "payload": {
                        "role": "user",
                        "content": "真正的问题在这里"
                    }
                }),
            ],
        );

        assert_eq!(derive_title(&path).as_deref(), Some("真正的问题在这里"));

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn falls_back_to_cwd_when_no_user_prompt_exists() {
        let dir = make_test_dir("cwd");
        let path = dir.join("rollout-cwd.jsonl");
        write_jsonl(
            &path,
            &[json!({
                "payload": {
                    "type": "system",
                    "cwd": "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
                }
            })],
        );

        assert_eq!(derive_title(&path).as_deref(), Some("在 xiaoduo-cc"));

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn load_recent_sessions_uses_file_name_fallback() {
        let dir = make_test_dir("fallback");
        let path = dir.join("rollout-no-title.jsonl");
        std::fs::write(
            &path,
            "{\"payload\":{\"role\":\"assistant\",\"content\":\"ignored\"}}\n",
        )
        .unwrap();

        let (items, total) = load_recent_sessions(&dir, 10).unwrap();

        assert_eq!(total, 1);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].title, "rollout-no-title");

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn load_session_detail_extracts_preview_entries() {
        let dir = make_test_dir("detail");
        let path = dir.join("rollout-detail.jsonl");
        write_jsonl(
            &path,
            &[
                json!({
                    "payload": {
                        "role": "user",
                        "content": "帮我继续开发"
                    }
                }),
                json!({
                    "payload": {
                        "role": "assistant",
                        "content": [{"text": "好的，我来处理。"}]
                    }
                }),
            ],
        );

        let detail = load_session_detail(&dir, &path).unwrap();

        assert_eq!(detail.title, "帮我继续开发");
        assert_eq!(detail.entries.len(), 2);
        assert_eq!(detail.entries[0].role, "user");
        assert_eq!(detail.entries[1].role, "assistant");

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn load_session_detail_rejects_paths_outside_sessions_dir() {
        let dir = make_test_dir("detail-scope");
        let outside_dir = make_test_dir("detail-outside");
        let outside = outside_dir.join("rollout-outside.jsonl");
        std::fs::write(&outside, "{\"role\":\"user\",\"content\":\"outside\"}\n").unwrap();

        let result = load_session_detail(&dir, &outside);

        assert!(matches!(result, Err(CoreError::InvalidData(_))));

        let _ = std::fs::remove_dir_all(dir);
        let _ = std::fs::remove_dir_all(outside_dir);
    }
}
