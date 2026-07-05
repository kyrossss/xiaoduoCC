use crate::core::models::{CoreError, RateLimitWindow};
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::Path;

const MAX_HISTORY_LINES: usize = 2000;
const DEFAULT_HISTORY_WINDOW_SECONDS: i64 = 7 * 24 * 60 * 60;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct QuotaHistoryEntry {
    pub account_key: String,
    pub captured_at: i64,
    pub primary_remaining_percent: Option<i32>,
    pub primary_used_percent: Option<f64>,
    pub secondary_remaining_percent: Option<i32>,
    pub secondary_used_percent: Option<f64>,
    #[serde(default)]
    pub source: String,
}

pub fn append_history_entry(
    path: &Path,
    account_key: &str,
    captured_at: i64,
    primary: Option<&RateLimitWindow>,
    secondary: Option<&RateLimitWindow>,
) -> Result<(), CoreError> {
    if primary.is_none() && secondary.is_none() {
        return Ok(());
    }

    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let entry = QuotaHistoryEntry {
        account_key: account_key.to_string(),
        captured_at,
        primary_remaining_percent: primary.map(|window| window.remaining_percent),
        primary_used_percent: primary.map(|window| window.used_percent),
        secondary_remaining_percent: secondary.map(|window| window.remaining_percent),
        secondary_used_percent: secondary.map(|window| window.used_percent),
        source: "api".into(),
    };

    let raw = serde_json::to_string(&entry)?;
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)?;
    writeln!(file, "{raw}")?;
    prune_history(path, MAX_HISTORY_LINES)?;
    Ok(())
}

pub fn load_recent_history_for_account(
    path: &Path,
    account_key: &str,
    now: i64,
) -> Result<Vec<QuotaHistoryEntry>, CoreError> {
    if !path.exists() {
        return Ok(Vec::new());
    }

    let min_captured_at = now.saturating_sub(DEFAULT_HISTORY_WINDOW_SECONDS);
    let raw = std::fs::read_to_string(path)?;
    let mut items = Vec::new();
    for line in raw.lines().filter(|line| !line.trim().is_empty()) {
        let item = match serde_json::from_str::<QuotaHistoryEntry>(line) {
            Ok(item) => item,
            Err(error) => {
                log::warn!("[小哆CC] skipping malformed quota history line: {error}");
                continue;
            }
        };
        if item.account_key == account_key && item.captured_at >= min_captured_at {
            items.push(item);
        }
    }
    items.sort_by_key(|item| item.captured_at);
    Ok(items)
}

fn prune_history(path: &Path, max_lines: usize) -> Result<(), CoreError> {
    if max_lines == 0 || !path.exists() {
        return Ok(());
    }

    let raw = std::fs::read_to_string(path)?;
    let mut lines: Vec<&str> = raw.lines().filter(|line| !line.trim().is_empty()).collect();
    if lines.len() <= max_lines {
        return Ok(());
    }

    lines = lines.split_off(lines.len() - max_lines);
    let mut data = lines.join("\n");
    data.push('\n');
    crate::core::auth::atomic_replace_file(path, data.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    fn temp_path(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "xiaoduo-cc-quota-history-{name}-{}.jsonl",
            uuid::Uuid::new_v4()
        ))
    }

    fn window(used: f64, remaining: i32) -> RateLimitWindow {
        RateLimitWindow {
            used_percent: used,
            remaining_percent: remaining,
            window_minutes: Some(300),
            resets_at: None,
        }
    }

    #[test]
    fn appends_and_loads_recent_account_history() {
        let path = temp_path("append-load");
        append_history_entry(&path, "active", 100, Some(&window(10.0, 90)), None).unwrap();
        append_history_entry(&path, "other", 110, Some(&window(20.0, 80)), None).unwrap();
        append_history_entry(&path, "active", 120, Some(&window(30.0, 70)), None).unwrap();

        let items = load_recent_history_for_account(&path, "active", 120).unwrap();

        assert_eq!(items.len(), 2);
        assert_eq!(items[0].primary_remaining_percent, Some(90));
        assert_eq!(items[1].primary_used_percent, Some(30.0));

        let _ = fs::remove_file(path);
    }

    #[test]
    fn ignores_malformed_history_lines() {
        let path = temp_path("malformed");
        fs::write(
            &path,
            "{\"accountKey\":\"active\",\"capturedAt\":100,\"primaryRemainingPercent\":80,\"primaryUsedPercent\":20}\nnot-json\n",
        )
        .unwrap();

        let items = load_recent_history_for_account(&path, "active", 100).unwrap();

        assert_eq!(items.len(), 1);
        assert_eq!(items[0].primary_remaining_percent, Some(80));

        let _ = fs::remove_file(path);
    }
}
