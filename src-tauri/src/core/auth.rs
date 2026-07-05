use crate::core::api_client::OAuthRefreshResponse;
use crate::core::backup_retention::{prune_with_default_policy, BackupEntryKind};
use crate::core::models::{AuthMode, CoreError, PlanType};
use base64::{engine::general_purpose, Engine as _};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AuthTokens {
    #[serde(default, alias = "id_token")]
    pub id_token: Option<String>,
    #[serde(default, alias = "access_token")]
    pub access_token: Option<String>,
    #[serde(default, alias = "refresh_token")]
    pub refresh_token: Option<String>,
    #[serde(default, alias = "account_id")]
    pub account_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AuthFile {
    #[serde(default, alias = "auth_mode")]
    pub auth_mode: Option<String>,
    #[serde(
        default,
        alias = "openai_api_key",
        alias = "apiKey",
        alias = "api_key",
        alias = "OPENAI_API_KEY"
    )]
    pub openai_api_key: Option<String>,
    #[serde(default)]
    pub tokens: AuthTokens,
    #[serde(default, alias = "last_refresh")]
    pub last_refresh: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct AuthSnapshot {
    pub account_key: String,
    pub email: String,
    pub account_name: Option<String>,
    pub workspace_name: Option<String>,
    pub profile_name: Option<String>,
    pub plan: PlanType,
    pub auth_mode: AuthMode,
    pub created_at: i64,
}

#[derive(Debug, Clone)]
pub struct ApiRequestContext {
    pub auth_mode: AuthMode,
    pub api_key: Option<String>,
    pub access_token: Option<String>,
    pub account_id: Option<String>,
}

impl ApiRequestContext {
    pub fn bearer_token(&self) -> Option<&str> {
        self.api_key
            .as_deref()
            .or(self.access_token.as_deref())
            .filter(|token| !token.trim().is_empty())
    }
}

pub fn current_timestamp() -> i64 {
    chrono::Utc::now().timestamp()
}

pub fn load_auth_file(path: &Path) -> Result<AuthFile, CoreError> {
    let raw = std::fs::read_to_string(path)?;
    let auth = serde_json::from_str::<AuthFile>(&raw)?;
    Ok(auth)
}

pub fn persist_oauth_refresh_response(
    auth_path: &Path,
    backup_dir: &Path,
    response: &OAuthRefreshResponse,
    refreshed_at: i64,
) -> Result<Option<PathBuf>, CoreError> {
    let raw = std::fs::read_to_string(auth_path)?;
    let mut value: Value = serde_json::from_str(&raw)?;
    let Some(root) = value.as_object_mut() else {
        return Err(CoreError::InvalidData(
            "auth.json root must be an object".into(),
        ));
    };

    let tokens = root
        .entry("tokens".to_string())
        .or_insert_with(|| Value::Object(Default::default()));
    let Some(tokens) = tokens.as_object_mut() else {
        return Err(CoreError::InvalidData(
            "auth.json tokens must be an object".into(),
        ));
    };

    tokens.insert(
        "access_token".to_string(),
        Value::String(response.access_token.clone()),
    );
    if let Some(id_token) = response.id_token.as_ref() {
        tokens.insert("id_token".to_string(), Value::String(id_token.clone()));
    }
    if let Some(refresh_token) = response.refresh_token.as_ref() {
        tokens.insert(
            "refresh_token".to_string(),
            Value::String(refresh_token.clone()),
        );
    }
    root.insert(
        "last_refresh".to_string(),
        Value::String(
            chrono::DateTime::from_timestamp(refreshed_at, 0)
                .unwrap_or_else(chrono::Utc::now)
                .to_rfc3339(),
        ),
    );

    let backup_path = backup_auth_for_token_refresh(auth_path, backup_dir, refreshed_at)?;
    let data = serde_json::to_string_pretty(&value)?;
    if let Err(error) = atomic_replace_file(auth_path, data.as_bytes()) {
        if let Some(backup_path) = backup_path.as_ref() {
            let _ = std::fs::copy(backup_path, auth_path);
        }
        return Err(error);
    }
    Ok(backup_path)
}

pub fn atomic_replace_file(path: &Path, bytes: &[u8]) -> Result<(), CoreError> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let tmp_path = path.with_extension(format!(
        "tmp-{}-{}",
        std::process::id(),
        chrono::Utc::now().timestamp_nanos_opt().unwrap_or_default()
    ));

    let write_result = (|| -> Result<(), CoreError> {
        let mut file = std::fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&tmp_path)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        std::fs::rename(&tmp_path, path)?;
        if let Some(parent) = path.parent() {
            if let Ok(parent_file) = std::fs::File::open(parent) {
                let _ = parent_file.sync_all();
            }
        }
        Ok(())
    })();

    if write_result.is_err() {
        let _ = std::fs::remove_file(&tmp_path);
    }

    write_result
}

pub fn make_api_request_context(auth: &AuthFile) -> Option<ApiRequestContext> {
    let auth_mode = detect_auth_mode(auth);
    let api_key = clean_secret(auth.openai_api_key.clone());
    let access_token = clean_secret(auth.tokens.access_token.clone());
    if api_key.is_none() && access_token.is_none() {
        return None;
    }

    Some(ApiRequestContext {
        auth_mode,
        api_key,
        access_token,
        account_id: auth.tokens.account_id.clone(),
    })
}

pub fn make_auth_snapshot(auth: &AuthFile, path: &Path) -> Result<AuthSnapshot, CoreError> {
    let claims = auth.tokens.id_token.as_deref().and_then(decode_jwt_claims);

    let email = first_claim_string(
        claims.as_ref(),
        &[
            "email",
            "https://api.openai.com/email",
            "preferred_username",
        ],
    )
    .or_else(|| auth.tokens.account_id.clone())
    .unwrap_or_else(|| "unknown@local".to_string());

    let account_name = first_claim_string(
        claims.as_ref(),
        &[
            "name",
            "account_name",
            "https://api.openai.com/account_name",
        ],
    );
    let workspace_name = first_claim_string(
        claims.as_ref(),
        &[
            "workspace_name",
            "organization_name",
            "https://api.openai.com/workspace_name",
        ],
    );
    let profile_name =
        first_claim_string(claims.as_ref(), &["profile_name", "given_name", "nickname"]);
    let plan = plan_from_claims(claims.as_ref());
    let auth_mode = detect_auth_mode(auth);
    let account_key = make_account_key(auth, &email);
    let created_at = file_timestamp(path).unwrap_or_else(current_timestamp);

    Ok(AuthSnapshot {
        account_key,
        email,
        account_name,
        workspace_name,
        profile_name,
        plan,
        auth_mode,
        created_at,
    })
}

fn detect_auth_mode(auth: &AuthFile) -> AuthMode {
    let explicit = auth
        .auth_mode
        .as_deref()
        .unwrap_or_default()
        .to_ascii_lowercase();
    if explicit.contains("api") || auth.openai_api_key.as_ref().is_some_and(|v| !v.is_empty()) {
        AuthMode::Apikey
    } else {
        AuthMode::Chatgpt
    }
}

fn make_account_key(auth: &AuthFile, email: &str) -> String {
    if email != "unknown@local" {
        return email.to_ascii_lowercase();
    }
    if let Some(account_id) = clean_secret(auth.tokens.account_id.clone()) {
        return account_id;
    }
    let seed = auth
        .openai_api_key
        .as_deref()
        .or(auth.tokens.access_token.as_deref())
        .or(auth.tokens.id_token.as_deref())
        .unwrap_or("local-auth");
    format!("local-{}", short_hash(seed))
}

fn clean_secret(value: Option<String>) -> Option<String> {
    value.and_then(|v| {
        let trimmed = v.trim().to_string();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        }
    })
}

fn backup_auth_for_token_refresh(
    auth_path: &Path,
    backup_dir: &Path,
    refreshed_at: i64,
) -> Result<Option<PathBuf>, CoreError> {
    if !auth_path.exists() {
        return Ok(None);
    }
    std::fs::create_dir_all(backup_dir)?;
    let backup_path = backup_dir.join(format!("auth-before-token-refresh-{refreshed_at}.json"));
    std::fs::copy(auth_path, &backup_path)?;
    prune_with_default_policy(backup_dir, BackupEntryKind::File);
    Ok(Some(backup_path))
}

fn short_hash(seed: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(seed.as_bytes());
    let digest = hasher.finalize();
    digest[..8].iter().map(|b| format!("{b:02x}")).collect()
}

fn decode_jwt_claims(token: &str) -> Option<Value> {
    let payload = token.split('.').nth(1)?;
    let mut padded = payload.to_string();
    while padded.len() % 4 != 0 {
        padded.push('=');
    }
    let decoded = general_purpose::URL_SAFE.decode(padded).ok()?;
    serde_json::from_slice(&decoded).ok()
}

fn first_claim_string(claims: Option<&Value>, keys: &[&str]) -> Option<String> {
    let claims = claims?;
    for key in keys {
        let Some(value) = claims.get(*key) else {
            continue;
        };
        if let Some(text) = value.as_str().map(str::trim).filter(|s| !s.is_empty()) {
            return Some(text.to_string());
        }
    }
    None
}

fn plan_from_claims(claims: Option<&Value>) -> PlanType {
    let Some(raw) = first_claim_string(
        claims,
        &[
            "plan",
            "plan_type",
            "account_plan",
            "https://api.openai.com/plan",
        ],
    ) else {
        return PlanType::Unknown;
    };
    match raw.to_ascii_lowercase().as_str() {
        "free" => PlanType::Free,
        "plus" | "chatgpt_plus" => PlanType::Plus,
        "pro" | "pro5x" | "pro_5x" | "5x_pro" => PlanType::Pro5x,
        "pro20x" | "pro_20x" | "20x_pro" => PlanType::Pro20x,
        "team" => PlanType::Team,
        "business" => PlanType::Business,
        "enterprise" => PlanType::Enterprise,
        "edu" | "education" => PlanType::Edu,
        _ => PlanType::Unknown,
    }
}

fn file_timestamp(path: &Path) -> Option<i64> {
    let metadata = std::fs::metadata(path).ok()?;
    let time = metadata.created().or_else(|_| metadata.modified()).ok()?;
    time.duration_since(UNIX_EPOCH)
        .ok()
        .map(|d| d.as_secs() as i64)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn make_test_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "xiaoduo-cc-auth-{label}-{}-{}",
            std::process::id(),
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn oauth_refresh_writeback_preserves_unknown_fields_and_writes_backup() {
        let dir = make_test_dir("writeback");
        let auth_path = dir.join("auth.json");
        let backup_dir = dir.join("backups");
        std::fs::write(
            &auth_path,
            serde_json::to_string_pretty(&json!({
                "auth_mode": "chatgpt",
                "custom_root": "keep-me",
                "tokens": {
                    "access_token": "old-access",
                    "id_token": "old-id",
                    "refresh_token": "old-refresh",
                    "account_id": "account-1",
                    "custom_token": "still-here"
                },
                "last_refresh": "old-refresh-time"
            }))
            .unwrap(),
        )
        .unwrap();

        let backup = persist_oauth_refresh_response(
            &auth_path,
            &backup_dir,
            &OAuthRefreshResponse {
                access_token: "new-access".into(),
                id_token: Some("new-id".into()),
                refresh_token: Some("new-refresh".into()),
            },
            1_800_000_000,
        )
        .unwrap()
        .expect("backup path");

        assert!(backup.exists());
        let backup_value: Value =
            serde_json::from_str(&std::fs::read_to_string(&backup).unwrap()).unwrap();
        assert_eq!(backup_value["tokens"]["access_token"], "old-access");

        let updated: Value =
            serde_json::from_str(&std::fs::read_to_string(&auth_path).unwrap()).unwrap();
        assert_eq!(updated["custom_root"], "keep-me");
        assert_eq!(updated["tokens"]["custom_token"], "still-here");
        assert_eq!(updated["tokens"]["account_id"], "account-1");
        assert_eq!(updated["tokens"]["access_token"], "new-access");
        assert_eq!(updated["tokens"]["id_token"], "new-id");
        assert_eq!(updated["tokens"]["refresh_token"], "new-refresh");
        assert_eq!(updated["last_refresh"], "2027-01-15T08:00:00+00:00");

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn oauth_refresh_writeback_keeps_existing_optional_tokens_when_absent() {
        let dir = make_test_dir("optional");
        let auth_path = dir.join("auth.json");
        let backup_dir = dir.join("backups");
        std::fs::write(
            &auth_path,
            serde_json::to_string_pretty(&json!({
                "tokens": {
                    "access_token": "old-access",
                    "id_token": "old-id",
                    "refresh_token": "old-refresh"
                }
            }))
            .unwrap(),
        )
        .unwrap();

        persist_oauth_refresh_response(
            &auth_path,
            &backup_dir,
            &OAuthRefreshResponse {
                access_token: "new-access".into(),
                id_token: None,
                refresh_token: None,
            },
            1_800_000_000,
        )
        .unwrap();

        let updated: Value =
            serde_json::from_str(&std::fs::read_to_string(&auth_path).unwrap()).unwrap();
        assert_eq!(updated["tokens"]["access_token"], "new-access");
        assert_eq!(updated["tokens"]["id_token"], "old-id");
        assert_eq!(updated["tokens"]["refresh_token"], "old-refresh");

        let _ = std::fs::remove_dir_all(dir);
    }
}
