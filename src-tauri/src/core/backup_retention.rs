use crate::core::models::CoreError;
use std::path::Path;

pub(crate) const DEFAULT_BACKUP_RETENTION_LIMIT: usize = 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum BackupEntryKind {
    File,
    Directory,
}

pub(crate) fn prune_old_backups(
    dir: &Path,
    keep_latest: usize,
    kind: BackupEntryKind,
) -> Result<usize, CoreError> {
    if keep_latest == 0 || !dir.exists() {
        return Ok(0);
    }

    let mut entries = Vec::new();
    for entry in std::fs::read_dir(dir)?.flatten() {
        let path = entry.path();
        let is_expected_kind = match kind {
            BackupEntryKind::File => path.is_file(),
            BackupEntryKind::Directory => path.is_dir(),
        };
        if !is_expected_kind {
            continue;
        }
        entries.push(path);
    }

    if entries.len() <= keep_latest {
        return Ok(0);
    }

    entries.sort_by(|a, b| backup_sort_key(b).cmp(&backup_sort_key(a)));

    let mut removed = 0usize;
    for path in entries.into_iter().skip(keep_latest) {
        match kind {
            BackupEntryKind::File => std::fs::remove_file(path)?,
            BackupEntryKind::Directory => std::fs::remove_dir_all(path)?,
        }
        removed += 1;
    }
    Ok(removed)
}

fn backup_sort_key(path: &Path) -> (i64, String) {
    let name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or_default()
        .to_string();
    (extract_first_integer(&name).unwrap_or(0), name)
}

fn extract_first_integer(name: &str) -> Option<i64> {
    let mut digits = String::new();
    let mut in_digits = false;

    for ch in name.chars() {
        if ch.is_ascii_digit() {
            digits.push(ch);
            in_digits = true;
            continue;
        }
        if in_digits {
            break;
        }
    }

    if digits.is_empty() {
        None
    } else {
        digits.parse().ok()
    }
}

pub(crate) fn log_backup_prune_result(dir: &Path, removed: usize) {
    if removed > 0 {
        log::info!(
            "[小哆CC] pruned {removed} old backup entries under {}",
            dir.display()
        );
    }
}

pub(crate) fn warn_backup_prune_error(dir: &Path, error: &CoreError) {
    log::warn!(
        "[小哆CC] failed to prune backup entries under {}: {error}",
        dir.display()
    );
}

pub(crate) fn prune_with_default_policy(dir: &Path, kind: BackupEntryKind) {
    match prune_old_backups(dir, DEFAULT_BACKUP_RETENTION_LIMIT, kind) {
        Ok(removed) => log_backup_prune_result(dir, removed),
        Err(error) => warn_backup_prune_error(dir, &error),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "xiaoduo-cc-backup-retention-{name}-{}",
            uuid::Uuid::new_v4()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn prunes_old_files_by_timestamp_in_name() {
        let dir = temp_dir("files");
        for ts in 1..=5 {
            fs::write(dir.join(format!("registry-{ts}.json")), "{}").unwrap();
        }

        let removed = prune_old_backups(&dir, 2, BackupEntryKind::File).unwrap();

        assert_eq!(removed, 3);
        assert!(dir.join("registry-5.json").exists());
        assert!(dir.join("registry-4.json").exists());
        assert!(!dir.join("registry-3.json").exists());

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn prunes_old_directories_by_timestamp_in_name() {
        let dir = temp_dir("dirs");
        for ts in 1..=4 {
            fs::create_dir_all(dir.join(format!("{ts}-skill-remove-abcd1234"))).unwrap();
        }

        let removed = prune_old_backups(&dir, 1, BackupEntryKind::Directory).unwrap();

        assert_eq!(removed, 3);
        assert!(dir.join("4-skill-remove-abcd1234").exists());
        assert!(!dir.join("3-skill-remove-abcd1234").exists());

        let _ = fs::remove_dir_all(dir);
    }
}
