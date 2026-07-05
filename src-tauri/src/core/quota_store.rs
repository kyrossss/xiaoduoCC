use crate::core::models::{CoreError, RateLimitWindow, UsageSource};
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::{Path, PathBuf};

const QUOTA_STORE_SCHEMA_VERSION: i32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct QuotaStoreFile {
    pub schema_version: i32,
    pub updated_at: i64,
    #[serde(default)]
    pub items: Vec<QuotaStoreItem>,
}

impl Default for QuotaStoreFile {
    fn default() -> Self {
        Self {
            schema_version: QUOTA_STORE_SCHEMA_VERSION,
            updated_at: 0,
            items: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct QuotaStoreItem {
    pub account_key: String,
    pub captured_at: i64,
    pub usage_source: UsageSource,
    pub primary_window: Option<RateLimitWindow>,
    pub secondary_window: Option<RateLimitWindow>,
    #[serde(default)]
    pub token_status: Option<String>,
}

pub fn load_or_default(path: &Path) -> QuotaStoreFile {
    load_or_default_with_recovery(path).0
}

pub fn load_or_default_with_recovery(path: &Path) -> (QuotaStoreFile, Option<PathBuf>) {
    match load(path) {
        Ok(store) => (store, None),
        Err(_) if path.exists() => {
            let backup_path = corrupt_backup_path(path);
            let backup = std::fs::rename(path, &backup_path)
                .or_else(|_| std::fs::copy(path, &backup_path).map(|_| ()))
                .ok()
                .map(|_| backup_path);
            (QuotaStoreFile::default(), backup)
        }
        Err(_) => (QuotaStoreFile::default(), None),
    }
}

fn load(path: &Path) -> Result<QuotaStoreFile, CoreError> {
    let raw = std::fs::read_to_string(path)?;
    let mut store = serde_json::from_str::<QuotaStoreFile>(&raw)?;
    store.schema_version = match store.schema_version {
        0 | QUOTA_STORE_SCHEMA_VERSION => QUOTA_STORE_SCHEMA_VERSION,
        other => {
            return Err(CoreError::InvalidData(format!(
                "Unsupported quota-store schema version: {other}"
            )));
        }
    };
    Ok(store)
}

fn corrupt_backup_path(path: &Path) -> PathBuf {
    let stamp = chrono::Utc::now().timestamp();
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("quota-store.json");
    path.with_file_name(format!("{file_name}.corrupt-{stamp}"))
}

pub fn save(path: &Path, store: &QuotaStoreFile) -> Result<(), CoreError> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let mut normalized = store.clone();
    normalized.schema_version = normalized.schema_version.max(QUOTA_STORE_SCHEMA_VERSION);
    let raw = serde_json::to_string_pretty(&normalized)?;
    atomic_replace_file(path, raw.as_bytes())?;
    Ok(())
}

fn atomic_replace_file(path: &Path, bytes: &[u8]) -> Result<(), CoreError> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let tmp_path = path.with_extension(format!(
        "tmp-{}-{}",
        std::process::id(),
        chrono::Utc::now().timestamp_nanos_opt().unwrap_or_default()
    ));
    let result = (|| -> Result<(), CoreError> {
        let mut file = std::fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&tmp_path)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        std::fs::rename(&tmp_path, path)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp_path);
    }
    result
}

pub fn find_item<'a>(store: &'a QuotaStoreFile, account_key: &str) -> Option<&'a QuotaStoreItem> {
    store
        .items
        .iter()
        .find(|item| item.account_key == account_key)
}

pub fn upsert_item(store: &mut QuotaStoreFile, item: QuotaStoreItem, updated_at: i64) -> bool {
    if let Some(existing) = store
        .items
        .iter_mut()
        .find(|existing| existing.account_key == item.account_key)
    {
        if *existing == item {
            return false;
        }
        *existing = item;
    } else {
        store.items.push(item);
    }
    store.schema_version = store.schema_version.max(QUOTA_STORE_SCHEMA_VERSION);
    store.updated_at = updated_at;
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_quota_path(test_name: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!(
            "xiaoduo-cc-quota-{test_name}-{}-{nanos}.json",
            std::process::id()
        ))
    }

    #[test]
    fn corrupt_quota_store_is_backed_up_before_defaulting() {
        let path = temp_quota_path("corrupt");
        std::fs::write(&path, "{not-json").unwrap();

        let (store, backup) = load_or_default_with_recovery(&path);

        assert_eq!(store, QuotaStoreFile::default());
        let backup = backup.expect("corrupt file should be backed up");
        assert!(backup.exists());
        assert!(!path.exists());

        let _ = std::fs::remove_file(backup);
    }

    #[test]
    fn unsupported_quota_schema_is_backed_up() {
        let path = temp_quota_path("schema");
        std::fs::write(
            &path,
            r#"{"schemaVersion":99,"updatedAt":0,"items":[]}"#,
        )
        .unwrap();

        let (_store, backup) = load_or_default_with_recovery(&path);

        assert!(backup.is_some());
        if let Some(backup) = backup {
            let _ = std::fs::remove_file(backup);
        }
    }
}
