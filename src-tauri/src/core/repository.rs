use crate::core::api_client::{RateLimitSnapshot, UsageFetchErrorKind};
use crate::core::auth::*;
use crate::core::backup_retention::{prune_with_default_policy, BackupEntryKind};
use crate::core::bootstrap_cache::{self, BootstrapStatePayload};
use crate::core::models::*;
use crate::core::quota_history;
use crate::core::quota_store::{self, QuotaStoreFile, QuotaStoreItem};
use crate::platform::paths::CodexPaths;
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::{Path, PathBuf};

const REGISTRY_SCHEMA_VERSION: i32 = 2;
const MIN_QUOTA_CACHE_TTL_SECONDS: i64 = 15 * 60;
const AUTO_SWITCH_COOLDOWN_SECONDS: i64 = 10 * 60;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RegistryFile {
    pub schema_version: i32,
    pub updated_at: i64,
    pub active_account_key: Option<String>,
    pub items: Vec<RegistryItem>,
    pub auto_switch: Option<AutoSwitchConfig>,
    pub api: Option<ApiConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RegistryItem {
    pub account_key: String,
    pub snapshot_path: String,
    pub email: String,
    pub alias: String,
    pub account_name: Option<String>,
    pub workspace_name: Option<String>,
    pub profile_name: Option<String>,
    pub plan: String,
    pub auth_mode: String,
    pub has_active_subscription: Option<bool>,
    pub subscription_expires_at: Option<i64>,
    pub subscription_will_renew: Option<bool>,
    pub created_at: i64,
    pub last_used_at: Option<i64>,
    pub last_usage_at: Option<i64>,
    pub cached_primary_window: Option<RateLimitWindow>,
    pub cached_secondary_window: Option<RateLimitWindow>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AutoSwitchConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_5h_threshold")]
    pub threshold_5h_percent: i32,
    #[serde(default = "default_weekly_threshold")]
    pub threshold_weekly_percent: i32,
}

fn default_5h_threshold() -> i32 {
    15
}
fn default_weekly_threshold() -> i32 {
    10
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ApiConfig {
    #[serde(default = "default_true")]
    pub usage_refresh_enabled: bool,
    #[serde(default = "default_true", alias = "teamNameRefreshEnabled")]
    pub account_metadata_refresh_enabled: bool,
}

impl Default for ApiConfig {
    fn default() -> Self {
        Self {
            usage_refresh_enabled: true,
            account_metadata_refresh_enabled: true,
        }
    }
}

fn default_true() -> bool {
    true
}

fn default_usage_refresh_interval() -> String {
    "1m".to_string()
}

fn normalize_usage_refresh_interval(interval: &str) -> Option<&'static str> {
    match interval {
        "30s" => Some("30s"),
        "1m" => Some("1m"),
        "3m" => Some("3m"),
        "5m" => Some("5m"),
        _ => None,
    }
}

pub(crate) fn usage_refresh_interval_seconds(interval: &str) -> u64 {
    match normalize_usage_refresh_interval(interval).unwrap_or("1m") {
        "30s" => 30,
        "1m" => 60,
        "3m" => 180,
        "5m" => 300,
        _ => 60,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct HotspotConfig {
    #[serde(default)]
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct XiaoduoCCSettings {
    #[serde(default)]
    pub hotspot: HotspotConfig,
    #[serde(default = "default_usage_refresh_interval")]
    pub usage_refresh_interval: String,
    #[serde(default)]
    pub device_id: Option<String>,
    #[serde(default)]
    pub api_proxy: ApiProxyConfigPayload,
}

#[derive(Debug, Default)]
pub(crate) struct ApiDiagnostics {
    pub usage_attempt_count: i32,
    pub usage_success_count: i32,
    pub name_attempt_count: i32,
    pub name_success_count: i32,
    pub last_usage_failure: Option<String>,
    pub last_usage_failure_account: Option<String>,
    pub last_name_failure: Option<String>,
    pub last_name_failure_account: Option<String>,
}

pub(crate) struct LoadedState {
    pub paths: AppPathState,
    pub settings: XiaoduoCCSettings,
    pub registry: RegistryFile,
    pub last_scan_at: i64,
    pub warnings: Vec<CoreWarning>,
    pub api_diagnostics: ApiDiagnostics,
    pub active_usage_api_status: ApiReachabilityStatus,
    pub active_usage_api_last_error: Option<String>,
}

pub struct Repository {
    paths: CodexPaths,
}

struct UsageFetchResult {
    snapshot: RateLimitSnapshot,
    auth_snapshot: Option<AuthSnapshot>,
}

impl Repository {
    pub fn new() -> Self {
        Self {
            paths: CodexPaths::new(),
        }
    }

    pub fn paths(&self) -> &CodexPaths {
        &self.paths
    }

    pub fn load_snapshot_local(&self) -> Result<CoreEnvelope<CoreSnapshotPayload>, CoreError> {
        let state = self.load_local_state_synced()?;
        let status = self.make_status_payload(&state);
        Ok(CoreEnvelope::ok_with_warnings(
            CoreSnapshotPayload { status },
            state.warnings,
        ))
    }

    pub(crate) fn load_local_state_synced(&self) -> Result<LoadedState, CoreError> {
        let mut sync_warnings = self.sync_local_runtime_state()?;
        let mut state = self.load_local_state()?;
        sync_warnings.append(&mut state.warnings);
        state.warnings = sync_warnings;
        Ok(state)
    }

    pub fn clean(&self) -> Result<CoreEnvelope<CleanPayload>, CoreError> {
        let mut registry = self.load_registry_or_empty();
        let original_count = registry.items.len();
        registry
            .items
            .retain(|item| Path::new(&item.snapshot_path).exists());
        let live_account_keys: std::collections::HashSet<_> = registry
            .items
            .iter()
            .map(|item| item.account_key.clone())
            .collect();

        let mut auth_backups_removed = 0i32;
        let mut registry_backups_removed = 0i32;

        if self.paths.auth_backups_dir.exists() {
            if let Ok(entries) = std::fs::read_dir(&self.paths.auth_backups_dir) {
                for entry in entries.flatten() {
                    let _ = std::fs::remove_file(entry.path());
                    auth_backups_removed += 1;
                }
            }
        }

        if self.paths.registry_backups_dir.exists() {
            if let Ok(entries) = std::fs::read_dir(&self.paths.registry_backups_dir) {
                for entry in entries.flatten() {
                    let _ = std::fs::remove_file(entry.path());
                    registry_backups_removed += 1;
                }
            }
        }

        if !registry
            .items
            .iter()
            .any(|i| Some(&i.account_key) == registry.active_account_key.as_ref())
        {
            registry.active_account_key = None;
        }
        registry.updated_at = current_timestamp();
        self.persist_registry(&registry, false)?;

        let mut quota_store = quota_store::load_or_default(&self.paths.quota_store_path);
        let original_quota_count = quota_store.items.len();
        quota_store
            .items
            .retain(|item| live_account_keys.contains(&item.account_key));
        if quota_store.items.len() != original_quota_count {
            quota_store.updated_at = current_timestamp();
            self.save_quota_store(&quota_store)?;
        }

        Ok(CoreEnvelope::ok(CleanPayload {
            auth_backups_removed,
            registry_backups_removed,
            stale_entries_removed: (original_count - registry.items.len()) as i32,
        }))
    }

    pub fn rebuild_registry(&self) -> Result<CoreEnvelope<RebuildRegistryPayload>, CoreError> {
        let registry = self.rebuild_registry_state()?;
        Ok(CoreEnvelope::ok(RebuildRegistryPayload {
            account_count: registry.items.len() as i32,
            active_account_key: registry.active_account_key,
            registry_updated: true,
        }))
    }

    pub fn import_current_account(
        &self,
    ) -> Result<CoreEnvelope<ImportCurrentAccountPayload>, CoreError> {
        self.paths.ensure_directories()?;

        let current_auth = self.load_current_auth_snapshot().ok_or_else(|| {
            CoreError::NotFound(format!(
                "No usable Codex login was found at {}. Open Codex, sign in, then import again.",
                self.paths.auth_path.display()
            ))
        })?;

        let mut registry = self.load_registry_or_empty();
        self.sync_current_auth_into_registry(&mut registry, &current_auth)?;

        Ok(CoreEnvelope::ok(ImportCurrentAccountPayload {
            account_count: registry.items.len() as i32,
            active_account_key: registry.active_account_key,
            auth_path: self.paths.auth_path.display().to_string(),
            registry_path: self.paths.registry_path.display().to_string(),
            imported: true,
        }))
    }

    pub fn list_accounts(&self) -> Result<CoreEnvelope<AccountListPayload>, CoreError> {
        let state = self.load_local_state_synced()?;
        let quota_store = quota_store::load_or_default(&self.paths.quota_store_path);
        let active_key = state.registry.active_account_key.as_deref();
        let mut items = state
            .registry
            .items
            .iter()
            .map(|item| {
                let quota = quota_store::find_item(&quota_store, &item.account_key);
                AccountSummaryPayload {
                    account_key: item.account_key.clone(),
                    email: item.email.clone(),
                    alias: item.alias.clone(),
                    display_name: account_display_name(item),
                    account_name: item.account_name.clone(),
                    workspace_name: item.workspace_name.clone(),
                    profile_name: item.profile_name.clone(),
                    plan: item.plan.clone(),
                    auth_mode: item.auth_mode.clone(),
                    active: active_key == Some(item.account_key.as_str()),
                    snapshot_path: item.snapshot_path.clone(),
                    snapshot_exists: Path::new(&item.snapshot_path).exists(),
                    created_at: item.created_at,
                    last_used_at: item.last_used_at,
                    last_usage_at: item.last_usage_at,
                    cached_primary_window: quota
                        .and_then(|quota| quota.primary_window.clone())
                        .or_else(|| item.cached_primary_window.clone()),
                    cached_secondary_window: quota
                        .and_then(|quota| quota.secondary_window.clone())
                        .or_else(|| item.cached_secondary_window.clone()),
                    quota_captured_at: quota.map(|quota| quota.captured_at).or(item.last_usage_at),
                    quota_source: quota.map(|quota| quota.usage_source.clone()),
                    token_status: quota.and_then(|quota| quota.token_status.clone()),
                    has_active_subscription: item.has_active_subscription,
                    subscription_expires_at: item.subscription_expires_at,
                    subscription_will_renew: item.subscription_will_renew,
                }
            })
            .collect::<Vec<_>>();
        items.sort_by(|a, b| {
            b.active
                .cmp(&a.active)
                .then_with(|| a.email.to_lowercase().cmp(&b.email.to_lowercase()))
        });

        Ok(CoreEnvelope::ok_with_warnings(
            AccountListPayload {
                total: items.len() as i32,
                items,
                active_account_key: state.registry.active_account_key,
                auth_path: self.paths.auth_path.display().to_string(),
                accounts_path: self.paths.accounts_dir.display().to_string(),
                registry_path: self.paths.registry_path.display().to_string(),
                quota_store_path: self.paths.quota_store_path.display().to_string(),
                last_scan_at: state.last_scan_at,
            },
            state.warnings,
        ))
    }

    pub fn set_auto_switch(
        &self,
        enabled: bool,
    ) -> Result<CoreEnvelope<AutoSwitchConfigPayload>, CoreError> {
        let mut registry = self.load_registry_or_empty();
        let previous_registry = registry.clone();
        let mut config = registry.auto_switch.clone().unwrap_or_default();
        config.enabled = enabled;
        registry.auto_switch = Some(config);
        registry.updated_at = current_timestamp();
        self.save_registry(&registry)?;

        if enabled {
            if let Err(error) = self.install_auto_switch_daemon_for_interval(
                usage_refresh_interval_seconds(&self.get_usage_refresh_interval()),
            ) {
                let _ = self.save_registry(&previous_registry);
                return Err(error);
            }
        } else {
            crate::platform::daemon::uninstall_daemon(&self.paths.launch_agent_path)?;
            let _ = self.clear_auto_switch_transient_state();
        }

        let payload = self.make_auto_switch_status(&registry);
        Ok(CoreEnvelope::ok(AutoSwitchConfigPayload {
            auto_switch: payload,
        }))
    }

    pub fn configure_auto_switch(
        &self,
        threshold_5h: Option<i32>,
        threshold_weekly: Option<i32>,
    ) -> Result<CoreEnvelope<AutoSwitchConfigPayload>, CoreError> {
        let mut registry = self.load_registry_or_empty();
        let mut config = registry.auto_switch.clone().unwrap_or_default();

        if let Some(t) = threshold_5h {
            if !(0..=100).contains(&t) {
                return Err(CoreError::InvalidData(format!(
                    "5h threshold must be 0-100, got {t}"
                )));
            }
            config.threshold_5h_percent = t;
        }
        if let Some(t) = threshold_weekly {
            if !(0..=100).contains(&t) {
                return Err(CoreError::InvalidData(format!(
                    "weekly threshold must be 0-100, got {t}"
                )));
            }
            config.threshold_weekly_percent = t;
        }

        registry.auto_switch = Some(config);
        registry.updated_at = current_timestamp();
        self.save_registry(&registry)?;

        let payload = self.make_auto_switch_status(&registry);
        Ok(CoreEnvelope::ok(AutoSwitchConfigPayload {
            auto_switch: payload,
        }))
    }

    pub fn set_api_proxy_config(
        &self,
        mode: ApiProxyMode,
        url: Option<String>,
    ) -> Result<CoreEnvelope<ApiModePayload>, CoreError> {
        let normalized =
            crate::core::api_client::sanitize_proxy_config(&ApiProxyConfigPayload { mode, url })?;
        let mut settings = self.load_settings();
        settings.api_proxy = normalized.clone();
        self.save_settings(&settings)?;

        Ok(CoreEnvelope::ok(ApiModePayload {
            api: ApiConfigPayload { proxy: normalized },
        }))
    }

    pub fn test_api_proxy_config(
        &self,
        mode: ApiProxyMode,
        url: Option<String>,
    ) -> Result<CoreEnvelope<ApiProxyTestPayload>, CoreError> {
        let context = load_auth_file(&self.paths.auth_path)
            .ok()
            .and_then(|auth| make_api_request_context(&auth));
        let payload = crate::core::api_client::test_api_connectivity(
            &ApiProxyConfigPayload { mode, url },
            context.as_ref(),
        );
        Ok(CoreEnvelope::ok(payload))
    }

    pub fn detect_api_proxy_config(
        &self,
    ) -> Result<CoreEnvelope<ApiProxyDetectPayload>, CoreError> {
        let context = load_auth_file(&self.paths.auth_path)
            .ok()
            .and_then(|auth| make_api_request_context(&auth));
        let payload = crate::core::api_client::detect_api_proxy_config(context.as_ref());
        Ok(CoreEnvelope::ok(payload))
    }

    /// Diagnostic-only: probe the ChatGPT usage endpoint and return a
    /// human-readable report (auth mode, top-level JSON keys, raw `rate_limit`
    /// object, and the parsed windows). Read-only; writes nothing. Used by the
    /// `usage-probe` CLI to confirm the real `wham/usage` response shape during
    /// on-device verification without guessing field names.
    pub fn probe_active_usage(&self) -> Result<String, CoreError> {
        let auth_file = load_auth_file(&self.paths.auth_path)
            .map_err(|_| CoreError::OperationFailed("未找到可用的 Codex 凭证".into()))?;
        let context = make_api_request_context(&auth_file)
            .ok_or_else(|| CoreError::OperationFailed("凭证中没有可用的 token".into()))?;

        if context.access_token.is_none() {
            return Ok(
                "account uses an API key (no ChatGPT OAuth token) — 5h/weekly windows are not available for this account type".into(),
            );
        }

        let proxy = self.load_settings().api_proxy;
        let (raw, snapshot) = crate::core::api_client::probe_rate_limits(&context, &proxy)
            .map_err(CoreError::OperationFailed)?;

        let top_keys: Vec<String> = raw
            .as_object()
            .map(|m| m.keys().cloned().collect())
            .unwrap_or_default();
        let rate_limit = raw.get("rate_limit").unwrap_or(&raw);
        let pretty =
            serde_json::to_string_pretty(rate_limit).unwrap_or_else(|_| "<unprintable>".into());

        Ok(format!(
            "== wham/usage probe ==\n\
             top-level keys: {top_keys:?}\n\
             rate_limit (or root) object:\n{pretty}\n\n\
             parsed primary (5h):   {:?}\n\
             parsed secondary (wk): {:?}\n\
             (if either parsed window is None while the JSON clearly has data, the field names differ — paste this output back)",
            snapshot.primary, snapshot.secondary
        ))
    }

    /// Fetch live rate-limit windows (5h + weekly) for the active local account
    /// from the ChatGPT backend. Successful ChatGPT/OAuth reads are persisted
    /// into the quota store so later daemon and diagnostic flows have the same
    /// source of truth as the overview UI. API-key accounts and fetch failures
    /// still return a renderable payload instead of erroring.
    pub fn load_active_usage(&self) -> CoreEnvelope<UsagePayload> {
        let now = current_timestamp();
        let auth_file = match load_auth_file(&self.paths.auth_path) {
            Ok(auth) => auth,
            Err(_) => {
                return CoreEnvelope::ok(UsagePayload {
                    primary: None,
                    secondary: None,
                    history: Vec::new(),
                    source: "local".into(),
                    reachable: false,
                    fetched_at: now,
                    error: Some("未找到可用的 Codex 凭证".into()),
                });
            }
        };

        let context = make_api_request_context(&auth_file);
        let auth_snapshot = make_auth_snapshot(&auth_file, &self.paths.auth_path).ok();

        let Some(context) = context else {
            return CoreEnvelope::ok(UsagePayload {
                primary: None,
                secondary: None,
                history: Vec::new(),
                source: "local".into(),
                reachable: false,
                fetched_at: now,
                error: Some("未找到可用的 Codex 凭证".into()),
            });
        };

        if context.access_token.is_none() {
            return CoreEnvelope::ok(UsagePayload {
                primary: None,
                secondary: None,
                history: Vec::new(),
                source: "apikey".into(),
                reachable: false,
                fetched_at: now,
                error: None,
            });
        }

        let proxy = self.load_settings().api_proxy;
        match self.fetch_rate_limits_with_oauth_recovery(
            &auth_file,
            &context,
            &proxy,
            auth_snapshot.clone(),
        ) {
            Ok(result) => {
                let primary = result.snapshot.primary;
                let secondary = result.snapshot.secondary;
                let mut warnings = Vec::new();
                let mut history = Vec::new();
                if let Some(auth_snapshot) = result.auth_snapshot.as_ref() {
                    if let Err(error) = self.persist_active_usage_snapshot(
                        auth_snapshot,
                        primary.clone(),
                        secondary.clone(),
                        now,
                    ) {
                        warnings.push(CoreWarning {
                            code: "USAGE_CACHE_WRITE_FAILED".into(),
                            message: format!("Failed to persist live usage data: {error}"),
                        });
                    }
                    match self.load_recent_quota_history(&auth_snapshot.account_key, now) {
                        Ok(items) => history = items,
                        Err(error) => warnings.push(CoreWarning {
                            code: "USAGE_HISTORY_READ_FAILED".into(),
                            message: format!("Failed to read usage history: {error}"),
                        }),
                    }
                } else {
                    warnings.push(CoreWarning {
                        code: "USAGE_ACCOUNT_SNAPSHOT_MISSING".into(),
                        message: "Live usage was fetched, but the active account snapshot could not be parsed.".into(),
                    });
                }

                CoreEnvelope::ok_with_warnings(
                    UsagePayload {
                        primary,
                        secondary,
                        history,
                        source: "api".into(),
                        reachable: true,
                        fetched_at: now,
                        error: None,
                    },
                    warnings,
                )
            }
            Err(error) => CoreEnvelope::ok(UsagePayload {
                primary: None,
                secondary: None,
                history: Vec::new(),
                source: "api".into(),
                reachable: false,
                fetched_at: now,
                error: Some(error),
            }),
        }
    }

    fn fetch_rate_limits_with_oauth_recovery(
        &self,
        auth_file: &AuthFile,
        context: &ApiRequestContext,
        proxy: &ApiProxyConfigPayload,
        original_snapshot: Option<AuthSnapshot>,
    ) -> Result<UsageFetchResult, String> {
        match crate::core::api_client::fetch_rate_limits(context, proxy) {
            Ok(snapshot) => Ok(UsageFetchResult {
                snapshot,
                auth_snapshot: original_snapshot,
            }),
            Err(error) if error.kind == UsageFetchErrorKind::AuthExpired => {
                let Some(refresh_token) = auth_file.tokens.refresh_token.as_deref() else {
                    return Err(error.message);
                };
                let response =
                    crate::core::api_client::refresh_chatgpt_oauth_token(refresh_token, proxy)
                        .map_err(|refresh_error| {
                            format!("{}; token refresh failed: {refresh_error}", error.message)
                        })?;
                let refreshed_at = current_timestamp();
                let backup_path = persist_oauth_refresh_response(
                    &self.paths.auth_path,
                    &self.paths.auth_backups_dir,
                    &response,
                    refreshed_at,
                )
                .map_err(|write_error| {
                    format!("token refresh succeeded but auth.json update failed: {write_error}")
                })?;

                let refreshed_auth =
                    load_auth_file(&self.paths.auth_path).map_err(|read_error| {
                        format!("failed to reload refreshed auth.json: {read_error}")
                    })?;
                let refreshed_snapshot = make_auth_snapshot(&refreshed_auth, &self.paths.auth_path)
                    .map_err(|snapshot_error| {
                        format!("refreshed auth.json could not be parsed: {snapshot_error}")
                    })?;
                if let Some(original_snapshot) = original_snapshot.as_ref() {
                    if original_snapshot.account_key != refreshed_snapshot.account_key {
                        if let Some(backup_path) = backup_path.as_ref() {
                            std::fs::copy(backup_path, &self.paths.auth_path).map_err(
                                |restore_error| {
                                    format!(
                                        "token refresh returned a different account and restoring auth.json failed: {restore_error}"
                                    )
                                },
                            )?;
                        }
                        return Err(format!(
                            "token refresh returned credentials for a different account ({} -> {}); restored previous auth.json, please re-login in Codex",
                            original_snapshot.account_key, refreshed_snapshot.account_key
                        ));
                    }
                }

                let mut registry = self.load_registry_or_empty();
                self.sync_current_auth_into_registry_with_backup(
                    &mut registry,
                    &refreshed_snapshot,
                    false,
                )
                .map_err(|sync_error| {
                    format!(
                        "token refresh succeeded but account snapshot sync failed: {sync_error}"
                    )
                })?;

                let refreshed_context = make_api_request_context(&refreshed_auth)
                    .ok_or_else(|| "refreshed auth.json has no usable token".to_string())?;
                let snapshot =
                    crate::core::api_client::fetch_rate_limits(&refreshed_context, proxy)
                        .map_err(|retry_error| retry_error.message)?;
                Ok(UsageFetchResult {
                    snapshot,
                    auth_snapshot: Some(refreshed_snapshot),
                })
            }
            Err(error) => Err(error.message),
        }
    }

    fn persist_active_usage_snapshot(
        &self,
        auth_snapshot: &AuthSnapshot,
        primary: Option<RateLimitWindow>,
        secondary: Option<RateLimitWindow>,
        captured_at: i64,
    ) -> Result<(), CoreError> {
        self.paths.ensure_directories()?;

        let mut registry = self.load_registry_or_empty();
        self.sync_current_auth_into_registry_with_backup(&mut registry, auth_snapshot, false)?;

        let mut registry_changed = false;
        if let Some(item) = registry
            .items
            .iter_mut()
            .find(|item| item.account_key == auth_snapshot.account_key)
        {
            if item.last_usage_at.map_or(true, |value| value < captured_at) {
                item.last_usage_at = Some(captured_at);
                registry_changed = true;
            }
            if item.cached_primary_window.take().is_some() {
                registry_changed = true;
            }
            if item.cached_secondary_window.take().is_some() {
                registry_changed = true;
            }
        } else {
            return Err(CoreError::OperationFailed(format!(
                "Active account {} was not present after registry sync",
                auth_snapshot.account_key
            )));
        }

        if registry_changed {
            registry.updated_at = captured_at;
            self.persist_registry(&registry, false)?;
        }

        let mut quota_store = quota_store::load_or_default(&self.paths.quota_store_path);
        let item = QuotaStoreItem {
            account_key: auth_snapshot.account_key.clone(),
            captured_at,
            usage_source: UsageSource::Api,
            primary_window: primary.clone(),
            secondary_window: secondary.clone(),
            token_status: Some("ok".into()),
        };
        if quota_store::upsert_item(&mut quota_store, item, captured_at) {
            self.save_quota_store(&quota_store)?;
        }
        quota_history::append_history_entry(
            &self.paths.quota_history_path,
            &auth_snapshot.account_key,
            captured_at,
            primary.as_ref(),
            secondary.as_ref(),
        )?;

        Ok(())
    }

    fn load_recent_quota_history(
        &self,
        account_key: &str,
        now: i64,
    ) -> Result<Vec<QuotaHistoryPoint>, CoreError> {
        let items = quota_history::load_recent_history_for_account(
            &self.paths.quota_history_path,
            account_key,
            now,
        )?;
        Ok(items
            .into_iter()
            .map(|item| QuotaHistoryPoint {
                captured_at: item.captured_at,
                primary_remaining_percent: item.primary_remaining_percent,
                primary_used_percent: item.primary_used_percent,
                secondary_remaining_percent: item.secondary_remaining_percent,
                secondary_used_percent: item.secondary_used_percent,
            })
            .collect())
    }

    pub(crate) fn run_daemon_once(
        &self,
        auto_switch_enabled: bool,
    ) -> Result<CoreEnvelope<DaemonRunPayload>, CoreError> {
        self.build_daemon_payload_with_execution(auto_switch_enabled, true)
    }

    pub(crate) fn preview_daemon_once(
        &self,
        auto_switch_enabled: bool,
    ) -> Result<CoreEnvelope<DaemonRunPayload>, CoreError> {
        self.build_daemon_payload_with_execution(auto_switch_enabled, false)
    }

    fn build_daemon_payload_with_execution(
        &self,
        auto_switch_enabled: bool,
        execute_switch: bool,
    ) -> Result<CoreEnvelope<DaemonRunPayload>, CoreError> {
        let executed_at = current_timestamp();
        let service_state =
            crate::platform::daemon::check_daemon_state(&self.paths.launch_agent_path);
        let usage_refresh = if execute_switch {
            self.refresh_active_usage_for_daemon(auto_switch_enabled)
        } else {
            daemon_usage_refresh_not_attempted("decision_only", "Usage refresh was not requested.")
        };
        let decision = self.build_auto_switch_decision(auto_switch_enabled);
        let execution = if execute_switch {
            self.execute_auto_switch_decision(&decision)
        } else {
            daemon_execution_not_attempted("decision_only", "Switch execution was not requested.")
        };
        let payload = DaemonRunPayload {
            executed_at,
            run_once: true,
            auto_switch_enabled,
            service_state,
            usage_refresh,
            decision,
            execution,
        };
        let mut envelope = CoreEnvelope::ok(payload);
        if execute_switch {
            if let Err(error) = self.append_auto_switch_log(&envelope.data) {
                envelope.warnings.push(CoreWarning {
                    code: "AUTO_SWITCH_LOG_WRITE_FAILED".into(),
                    message: format!("Failed to append auto-switch log: {error}"),
                });
            }
        }
        Ok(envelope)
    }

    fn refresh_active_usage_for_daemon(
        &self,
        auto_switch_enabled: bool,
    ) -> DaemonUsageRefreshPayload {
        if !auto_switch_enabled {
            return daemon_usage_refresh_not_attempted(
                "disabled",
                "Auto-switch is disabled; usage refresh skipped.",
            );
        }

        let envelope = self.load_active_usage();
        let usage = envelope.data;
        let has_window = usage.primary.is_some() || usage.secondary.is_some();
        let code = if usage.reachable && has_window {
            "ok"
        } else if usage.source == "apikey" {
            "no_usage_windows"
        } else if usage.error.is_some() {
            "refresh_failed"
        } else {
            "empty_usage"
        };
        let message = match code {
            "ok" => "Active usage refreshed and cached.",
            "no_usage_windows" => "API-key accounts do not expose ChatGPT quota windows.",
            "refresh_failed" => "Active usage refresh failed.",
            _ => "Active usage refresh returned no quota windows.",
        };

        DaemonUsageRefreshPayload {
            attempted: true,
            code: code.into(),
            message: message.into(),
            source: usage.source,
            reachable: usage.reachable,
            fetched_at: Some(usage.fetched_at),
            error: usage.error,
        }
    }

    fn build_auto_switch_decision(&self, auto_switch_enabled: bool) -> DaemonDecisionPayload {
        let registry = self.load_registry_or_empty();
        let config = registry.auto_switch.clone().unwrap_or_default();
        let settings = self.load_settings();
        let quota_store = quota_store::load_or_default(&self.paths.quota_store_path);
        let threshold_5h = config.threshold_5h_percent;
        let threshold_weekly = config.threshold_weekly_percent;
        let now = current_timestamp();
        let quota_cache_ttl = quota_cache_ttl_seconds(&settings.usage_refresh_interval);

        if !auto_switch_enabled {
            return DaemonDecisionPayload {
                action: "none".into(),
                code: "disabled".into(),
                message: "Auto-switch is disabled.".into(),
                threshold_5h_percent: threshold_5h,
                threshold_weekly_percent: threshold_weekly,
                cooldown_until: None,
                active_account: None,
                candidate_account: None,
            };
        }

        if let Some(cooldown_until) = self.active_auto_switch_cooldown(now) {
            return DaemonDecisionPayload {
                action: "none".into(),
                code: "cooldown".into(),
                message: format!(
                    "Auto-switch is cooling down until {cooldown_until}; switch execution skipped."
                ),
                threshold_5h_percent: threshold_5h,
                threshold_weekly_percent: threshold_weekly,
                cooldown_until: Some(cooldown_until),
                active_account: None,
                candidate_account: None,
            };
        }

        let Some(active_key) = registry.active_account_key.as_deref() else {
            return DaemonDecisionPayload {
                action: "none".into(),
                code: "no_active_account".into(),
                message: "No active account is registered.".into(),
                threshold_5h_percent: threshold_5h,
                threshold_weekly_percent: threshold_weekly,
                cooldown_until: None,
                active_account: None,
                candidate_account: None,
            };
        };

        let active_item = registry
            .items
            .iter()
            .find(|item| item.account_key == active_key);
        let active_quota = quota_store::find_item(&quota_store, active_key);
        let active_account = active_item.map(|item| make_daemon_account_usage(item, active_quota));

        let Some(active_quota) = active_quota else {
            return DaemonDecisionPayload {
                action: "refresh".into(),
                code: "active_usage_missing".into(),
                message: "Active account has no cached quota data yet.".into(),
                threshold_5h_percent: threshold_5h,
                threshold_weekly_percent: threshold_weekly,
                cooldown_until: None,
                active_account,
                candidate_account: None,
            };
        };

        if quota_is_stale(active_quota, now, quota_cache_ttl) {
            return DaemonDecisionPayload {
                action: "refresh".into(),
                code: "active_usage_stale".into(),
                message:
                    "Active account quota cache is stale and should be refreshed before switching."
                        .into(),
                threshold_5h_percent: threshold_5h,
                threshold_weekly_percent: threshold_weekly,
                cooldown_until: None,
                active_account,
                candidate_account: None,
            };
        }

        if !has_any_usage_window(active_quota) {
            return DaemonDecisionPayload {
                action: "refresh".into(),
                code: "active_usage_empty".into(),
                message: "Active account quota data has no usable windows.".into(),
                threshold_5h_percent: threshold_5h,
                threshold_weekly_percent: threshold_weekly,
                cooldown_until: None,
                active_account,
                candidate_account: None,
            };
        }

        if !quota_crosses_threshold(active_quota, threshold_5h, threshold_weekly) {
            return DaemonDecisionPayload {
                action: "none".into(),
                code: "active_healthy".into(),
                message: "Active account remains above the configured thresholds.".into(),
                threshold_5h_percent: threshold_5h,
                threshold_weekly_percent: threshold_weekly,
                cooldown_until: None,
                active_account,
                candidate_account: None,
            };
        }

        let candidate = registry
            .items
            .iter()
            .filter(|item| item.account_key != active_key)
            .filter_map(|item| {
                let quota = quota_store::find_item(&quota_store, &item.account_key)?;
                if !quota_is_stale(quota, now, quota_cache_ttl)
                    && quota_is_switch_candidate(quota, threshold_5h, threshold_weekly)
                {
                    Some((item, quota, quota_candidate_score(quota)))
                } else {
                    None
                }
            })
            .max_by_key(|(_, quota, score)| (*score, quota.captured_at));

        if let Some((candidate_item, candidate_quota, _)) = candidate {
            return DaemonDecisionPayload {
                action: "switch_candidate".into(),
                code: "candidate_ready".into(),
                message:
                    "Active account is below threshold and a healthier candidate is available."
                        .into(),
                threshold_5h_percent: threshold_5h,
                threshold_weekly_percent: threshold_weekly,
                cooldown_until: None,
                active_account,
                candidate_account: Some(make_daemon_account_usage(
                    candidate_item,
                    Some(candidate_quota),
                )),
            };
        }

        DaemonDecisionPayload {
            action: "none".into(),
            code: "no_healthy_candidate".into(),
            message:
                "Active account is below threshold, but no cached healthy candidate is available."
                    .into(),
            threshold_5h_percent: threshold_5h,
            threshold_weekly_percent: threshold_weekly,
            cooldown_until: None,
            active_account,
            candidate_account: None,
        }
    }

    fn execute_auto_switch_decision(
        &self,
        decision: &DaemonDecisionPayload,
    ) -> DaemonExecutionPayload {
        self.execute_auto_switch_decision_inner(decision, true)
    }

    fn execute_auto_switch_decision_inner(
        &self,
        decision: &DaemonDecisionPayload,
        restart_codex: bool,
    ) -> DaemonExecutionPayload {
        if decision.action != "switch_candidate" {
            return daemon_execution_not_attempted(
                "no_switch_needed",
                "Decision did not request an account switch.",
            );
        }

        let Some(candidate) = decision.candidate_account.as_ref() else {
            return DaemonExecutionPayload {
                attempted: true,
                switched: false,
                code: "candidate_missing".into(),
                message: "Decision requested a switch but did not include a candidate account."
                    .into(),
                previous_account_key: decision
                    .active_account
                    .as_ref()
                    .map(|account| account.account_key.clone()),
                activated_account_key: None,
                auth_backup_path: None,
                error: Some("candidate account missing".into()),
            };
        };

        match self.activate_account_inner(&candidate.account_key, restart_codex) {
            Ok(execution) => {
                if execution.switched {
                    if let Err(error) = self.write_auto_switch_cooldown(current_timestamp()) {
                        return DaemonExecutionPayload {
                            attempted: true,
                            switched: true,
                            code: "activated_cooldown_write_failed".into(),
                            message: format!(
                                "Activated candidate account, but cooldown state could not be written: {error}"
                            ),
                            previous_account_key: execution.previous_account_key,
                            activated_account_key: execution.activated_account_key,
                            auth_backup_path: execution.auth_backup_path,
                            error: Some(error.to_string()),
                        };
                    }
                }
                execution
            }
            Err(error) => DaemonExecutionPayload {
                attempted: true,
                switched: false,
                code: "activation_failed".into(),
                message: "Failed to activate the selected account.".into(),
                previous_account_key: decision
                    .active_account
                    .as_ref()
                    .map(|account| account.account_key.clone()),
                activated_account_key: Some(candidate.account_key.clone()),
                auth_backup_path: None,
                error: Some(error.to_string()),
            },
        }
    }

    fn active_auto_switch_cooldown(&self, now: i64) -> Option<i64> {
        let raw = std::fs::read_to_string(&self.paths.auto_switch_snooze_path).ok()?;
        let value = serde_json::from_str::<serde_json::Value>(&raw).ok()?;
        let switched_at = value
            .get("switchedAt")
            .and_then(serde_json::Value::as_i64)?;
        let cooldown_seconds = value
            .get("cooldownSeconds")
            .and_then(serde_json::Value::as_i64)
            .unwrap_or(AUTO_SWITCH_COOLDOWN_SECONDS)
            .max(0);
        let cooldown_until = switched_at + cooldown_seconds;
        if cooldown_until > now {
            Some(cooldown_until)
        } else {
            let _ = std::fs::remove_file(&self.paths.auto_switch_snooze_path);
            None
        }
    }

    fn write_auto_switch_cooldown(&self, switched_at: i64) -> Result<(), CoreError> {
        if let Some(parent) = self.paths.auto_switch_snooze_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let payload = serde_json::json!({
            "switchedAt": switched_at,
            "cooldownSeconds": AUTO_SWITCH_COOLDOWN_SECONDS,
            "cooldownUntil": switched_at + AUTO_SWITCH_COOLDOWN_SECONDS,
        });
        std::fs::write(
            &self.paths.auto_switch_snooze_path,
            serde_json::to_string_pretty(&payload)?,
        )?;
        Ok(())
    }

    fn activate_account_inner(
        &self,
        account_key: &str,
        restart_codex: bool,
    ) -> Result<DaemonExecutionPayload, CoreError> {
        self.paths.ensure_directories()?;
        let mut registry = self.load_registry_or_empty();
        let previous_account_key = registry.active_account_key.clone();
        let now = current_timestamp();

        let candidate = registry
            .items
            .iter()
            .find(|item| item.account_key == account_key)
            .cloned()
            .ok_or_else(|| CoreError::NotFound(format!("Account not found: {account_key}")))?;

        let snapshot_path = PathBuf::from(&candidate.snapshot_path);
        let candidate_auth = load_auth_file(&snapshot_path)?;
        let candidate_snapshot = make_auth_snapshot(&candidate_auth, &snapshot_path)?;
        if candidate_snapshot.account_key != account_key {
            return Err(CoreError::InvalidData(format!(
                "Snapshot account key mismatch: expected {account_key}, got {}",
                candidate_snapshot.account_key
            )));
        }

        let auth_backup_path = self.backup_current_auth(account_key, now)?;
        let snapshot_bytes = std::fs::read(&snapshot_path)?;
        if let Err(error) = atomic_replace_file(&self.paths.auth_path, &snapshot_bytes) {
            if let Some(backup_path) = auth_backup_path.as_ref() {
                let _ = std::fs::copy(backup_path, &self.paths.auth_path);
            }
            return Err(CoreError::OperationFailed(format!(
                "Failed to activate account and restored previous auth.json when possible: {error}"
            )));
        }

        registry.active_account_key = Some(account_key.to_string());
        if let Some(item) = registry
            .items
            .iter_mut()
            .find(|item| item.account_key == account_key)
        {
            item.last_used_at = Some(now);
        }
        registry.updated_at = now;
        self.persist_registry(&registry, true)?;

        let restart_outcome = if restart_codex {
            Some(self.restart_codex_after_activation())
        } else {
            None
        };

        let (code, message, restart_error) = match restart_outcome {
            Some(Ok(Some(first_error))) => (
                "activated_restart_recovered",
                "Activated candidate account. Codex restart failed once, then launch retry succeeded."
                    .into(),
                Some(first_error),
            ),
            Some(Ok(None)) => (
                "activated",
                "Activated candidate account and restarted Codex.".into(),
                None,
            ),
            Some(Err(error)) => (
                "activated_restart_failed",
                format!("Activated candidate account, but Codex restart failed: {error}"),
                Some(error),
            ),
            None => ("activated", "Activated candidate account.".into(), None),
        };

        Ok(DaemonExecutionPayload {
            attempted: true,
            switched: true,
            code: code.into(),
            message,
            previous_account_key,
            activated_account_key: Some(account_key.to_string()),
            auth_backup_path: auth_backup_path.map(|path| path.display().to_string()),
            error: restart_error,
        })
    }

    fn restart_codex_after_activation(&self) -> Result<Option<String>, String> {
        match crate::platform::process::restart_codex_app() {
            Ok(()) => Ok(None),
            Err(first_error) => {
                let first_error = first_error.to_string();
                log::warn!(
                    "[小哆CC] Codex restart failed after account activation, retrying launch: {first_error}"
                );
                std::thread::sleep(std::time::Duration::from_secs(2));
                crate::platform::process::launch_codex_app().map_err(|second_error| {
                    format!("{first_error}; launch retry failed: {second_error}")
                })?;
                Ok(Some(first_error))
            }
        }
    }

    fn backup_current_auth(
        &self,
        next_account_key: &str,
        captured_at: i64,
    ) -> Result<Option<PathBuf>, CoreError> {
        if !self.paths.auth_path.exists() {
            return Ok(None);
        }

        std::fs::create_dir_all(&self.paths.auth_backups_dir)?;
        let backup_name = format!(
            "auth-before-switch-{}-to-{}.json",
            captured_at,
            safe_file_stem(next_account_key)
        );
        let backup_path = self.paths.auth_backups_dir.join(backup_name);
        std::fs::copy(&self.paths.auth_path, &backup_path)?;
        prune_with_default_policy(&self.paths.auth_backups_dir, BackupEntryKind::File);
        Ok(Some(backup_path))
    }

    fn append_auto_switch_log(&self, payload: &DaemonRunPayload) -> Result<(), CoreError> {
        if let Some(parent) = self.paths.auto_switch_log_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let raw = serde_json::to_string(payload)?;
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.paths.auto_switch_log_path)?;
        writeln!(file, "{raw}")?;
        Ok(())
    }

    pub fn diagnose(&self) -> Result<CoreEnvelope<DiagnosePayload>, CoreError> {
        let state = self.load_local_state_synced()?;
        Ok(CoreEnvelope::ok(DiagnosePayload {
            paths: state.paths,
            core_version: env!("CARGO_PKG_VERSION").into(),
            platform: DiagnosePlatform {
                os: std::env::consts::OS.into(),
                arch: std::env::consts::ARCH.into(),
            },
            registry_state: DiagnoseRegistryState {
                account_count: state.registry.items.len() as i32,
            },
            session_state: DiagnoseSessionState {
                latest_rollout_found: false,
            },
            api_state: DiagnoseApiState {
                usage_attempt_count: state.api_diagnostics.usage_attempt_count,
                usage_success_count: state.api_diagnostics.usage_success_count,
                name_attempt_count: state.api_diagnostics.name_attempt_count,
                name_success_count: state.api_diagnostics.name_success_count,
                last_usage_failure: state.api_diagnostics.last_usage_failure,
                last_usage_failure_account: state.api_diagnostics.last_usage_failure_account,
                last_name_failure: state.api_diagnostics.last_name_failure,
                last_name_failure_account: state.api_diagnostics.last_name_failure_account,
            },
        }))
    }

    pub fn load_image_generation_compatibility(
        &self,
    ) -> Result<CoreEnvelope<ImageGenerationCompatibilityPayload>, CoreError> {
        let state =
            crate::core::codex_features::load_image_generation_feature(&self.paths.config_path)?;
        Ok(CoreEnvelope::ok(ImageGenerationCompatibilityPayload {
            config_path: self.paths.config_path.display().to_string(),
            disabled: state.disabled,
            current_value: state.value,
            changed: false,
        }))
    }

    pub fn disable_image_generation_for_relay(
        &self,
    ) -> Result<CoreEnvelope<ImageGenerationCompatibilityPayload>, CoreError> {
        let changed =
            crate::core::codex_features::ensure_image_generation_disabled(&self.paths.config_path)?;
        let state =
            crate::core::codex_features::load_image_generation_feature(&self.paths.config_path)?;
        Ok(CoreEnvelope::ok(ImageGenerationCompatibilityPayload {
            config_path: self.paths.config_path.display().to_string(),
            disabled: state.disabled,
            current_value: state.value,
            changed,
        }))
    }

    pub fn load_auto_switch_log(
        &self,
        limit: Option<i32>,
    ) -> Result<CoreEnvelope<AutoSwitchLogPayload>, CoreError> {
        let normalized_limit = limit.unwrap_or(20).clamp(1, 200) as usize;
        let path = self.paths.auto_switch_log_path.display().to_string();
        if !self.paths.auto_switch_log_path.exists() {
            return Ok(CoreEnvelope::ok(AutoSwitchLogPayload {
                path,
                exists: false,
                total: 0,
                entries: Vec::new(),
            }));
        }

        let raw = std::fs::read_to_string(&self.paths.auto_switch_log_path)?;
        let lines: Vec<&str> = raw.lines().filter(|line| !line.trim().is_empty()).collect();
        let total = lines.len() as i32;
        let entries = lines
            .iter()
            .rev()
            .take(normalized_limit)
            .filter_map(|line| serde_json::from_str::<DaemonRunPayload>(line).ok())
            .collect();

        Ok(CoreEnvelope::ok(AutoSwitchLogPayload {
            path,
            exists: true,
            total,
            entries,
        }))
    }

    // -----------------------------------------------------------------------
    // Internal helpers
    // -----------------------------------------------------------------------

    pub(crate) fn sync_local_runtime_state(&self) -> Result<Vec<CoreWarning>, CoreError> {
        let mut warnings: Vec<CoreWarning> = Vec::new();
        let current_auth = self.load_current_auth_snapshot();
        let (mut registry, registry_recovery) = self.load_registry_or_empty_with_recovery();
        if let Some(path) = registry_recovery {
            warnings.push(CoreWarning {
                code: "REGISTRY_CORRUPT_BACKED_UP".into(),
                message: format!(
                    "registry.json could not be parsed and was moved to {}. A fresh registry will be rebuilt from local account snapshots.",
                    path.display()
                ),
            });
        }
        let (mut quota_store, quota_recovery) =
            quota_store::load_or_default_with_recovery(&self.paths.quota_store_path);
        if let Some(path) = quota_recovery {
            warnings.push(CoreWarning {
                code: "QUOTA_STORE_CORRUPT_BACKED_UP".into(),
                message: format!(
                    "quota-store.json could not be parsed and was moved to {}. Quota cache will be refreshed from the API.",
                    path.display()
                ),
            });
        }
        if let Some(ref current_auth) = current_auth {
            if let Err(error) = self.sync_current_auth_into_registry(&mut registry, current_auth) {
                warnings.push(CoreWarning {
                    code: "CURRENT_AUTH_SYNC_FAILED".into(),
                    message: format!(
                        "Failed to sync current auth.json into the 小哆CC registry: {error}"
                    ),
                });
            }
        }
        if let Err(error) =
            self.sync_legacy_registry_quota_into_store(&mut registry, &mut quota_store)
        {
            warnings.push(CoreWarning {
                code: "LEGACY_QUOTA_MIGRATION_FAILED".into(),
                message: format!("Failed to migrate legacy account quota cache: {error}"),
            });
        }
        Ok(warnings)
    }

    pub(crate) fn load_local_state(&self) -> Result<LoadedState, CoreError> {
        let mut warnings: Vec<CoreWarning> = Vec::new();
        let settings = self.load_settings();
        let (registry, registry_recovery) = self.load_registry_or_empty_with_recovery();
        if let Some(path) = registry_recovery {
            warnings.push(CoreWarning {
                code: "REGISTRY_CORRUPT_BACKED_UP".into(),
                message: format!(
                    "registry.json could not be parsed and was moved to {}. A fresh registry will be rebuilt from local account snapshots.",
                    path.display()
                ),
            });
        }
        if !self.paths.registry_path.exists() {
            warnings.push(CoreWarning {
                code: "REGISTRY_MISSING".into(),
                message: "No local account registry found yet.".into(),
            });
        }

        let last_scan_at = current_timestamp();

        let app_paths = AppPathState {
            codex_home: self.paths.codex_home.display().to_string(),
            config_path: self.paths.config_path.display().to_string(),
            accounts_path: self.paths.accounts_dir.display().to_string(),
            auth_path: self.paths.auth_path.display().to_string(),
            registry_path: self.paths.registry_path.display().to_string(),
            sessions_path: self.paths.sessions_dir.display().to_string(),
            launch_agent_path: self.paths.launch_agent_path.display().to_string(),
            auto_switch_log_path: self.paths.auto_switch_log_path.display().to_string(),
            auth_exists: self.paths.auth_path.exists(),
            registry_exists: self.paths.registry_path.exists(),
            sessions_exists: self.paths.sessions_dir.exists(),
        };

        Ok(LoadedState {
            paths: app_paths,
            settings,
            registry,
            last_scan_at,
            warnings,
            api_diagnostics: ApiDiagnostics::default(),
            active_usage_api_status: ApiReachabilityStatus::Unknown,
            active_usage_api_last_error: None,
        })
    }

    fn load_current_auth_snapshot(&self) -> Option<AuthSnapshot> {
        load_auth_file(&self.paths.auth_path)
            .ok()
            .and_then(|af| make_auth_snapshot(&af, &self.paths.auth_path).ok())
    }

    fn sync_current_auth_into_registry(
        &self,
        registry: &mut RegistryFile,
        current_auth: &AuthSnapshot,
    ) -> Result<(), CoreError> {
        self.sync_current_auth_into_registry_with_backup(registry, current_auth, true)
    }

    fn sync_current_auth_into_registry_with_backup(
        &self,
        registry: &mut RegistryFile,
        current_auth: &AuthSnapshot,
        create_backup: bool,
    ) -> Result<(), CoreError> {
        self.paths.ensure_directories()?;

        let snapshot_path = self.make_snapshot_path(&current_auth.account_key);
        let snapshot_path_string = snapshot_path.display().to_string();
        let now = current_timestamp();
        let mut changed = false;

        if self.paths.auth_path.exists() {
            let auth_bytes = std::fs::read(&self.paths.auth_path)?;
            let existing_bytes = std::fs::read(&snapshot_path).ok();
            if existing_bytes.as_ref() != Some(&auth_bytes) {
                std::fs::write(&snapshot_path, auth_bytes)?;
                changed = true;
            }
        }

        let plan = format!("{:?}", current_auth.plan).to_lowercase();
        let auth_mode = format!("{:?}", current_auth.auth_mode).to_lowercase();

        match registry
            .items
            .iter_mut()
            .find(|item| item.account_key == current_auth.account_key)
        {
            Some(item) => {
                if item.snapshot_path != snapshot_path_string {
                    item.snapshot_path = snapshot_path_string.clone();
                    changed = true;
                }
                if item.email != current_auth.email {
                    item.email = current_auth.email.clone();
                    changed = true;
                }
                if item.account_name != current_auth.account_name {
                    item.account_name = current_auth.account_name.clone();
                    changed = true;
                }
                if item.workspace_name.is_none() && current_auth.workspace_name.is_some() {
                    item.workspace_name = current_auth.workspace_name.clone();
                    changed = true;
                }
                if item.profile_name != current_auth.profile_name {
                    item.profile_name = current_auth.profile_name.clone();
                    changed = true;
                }
                if item.plan != plan {
                    item.plan = plan.clone();
                    changed = true;
                }
                if item.auth_mode != auth_mode {
                    item.auth_mode = auth_mode.clone();
                    changed = true;
                }
                if item.last_used_at.is_none() {
                    item.last_used_at = Some(now);
                    changed = true;
                }
            }
            None => {
                registry.items.push(RegistryItem {
                    account_key: current_auth.account_key.clone(),
                    snapshot_path: snapshot_path_string,
                    email: current_auth.email.clone(),
                    alias: String::new(),
                    account_name: current_auth.account_name.clone(),
                    workspace_name: current_auth.workspace_name.clone(),
                    profile_name: current_auth.profile_name.clone(),
                    plan,
                    auth_mode,
                    has_active_subscription: None,
                    subscription_expires_at: None,
                    subscription_will_renew: None,
                    created_at: current_auth.created_at,
                    last_used_at: Some(now),
                    last_usage_at: None,
                    cached_primary_window: None,
                    cached_secondary_window: None,
                });
                changed = true;
            }
        }

        if registry.active_account_key.as_deref() != Some(current_auth.account_key.as_str()) {
            registry.active_account_key = Some(current_auth.account_key.clone());
            changed = true;
        }

        if changed {
            registry
                .items
                .sort_by(|a, b| a.email.to_lowercase().cmp(&b.email.to_lowercase()));
            registry.updated_at = now;
            self.persist_registry(registry, create_backup)?;
        }

        Ok(())
    }

    fn sync_legacy_registry_quota_into_store(
        &self,
        registry: &mut RegistryFile,
        quota_store: &mut QuotaStoreFile,
    ) -> Result<(), CoreError> {
        let mut quota_store_changed = false;
        let mut registry_changed = false;

        for item in &mut registry.items {
            if item.cached_primary_window.is_none() && item.cached_secondary_window.is_none() {
                continue;
            }

            if quota_store::find_item(quota_store, &item.account_key).is_none() {
                let captured_at = item
                    .last_usage_at
                    .or(item.last_used_at)
                    .unwrap_or(item.created_at);
                let migrated = QuotaStoreItem {
                    account_key: item.account_key.clone(),
                    captured_at,
                    usage_source: UsageSource::Api,
                    primary_window: item.cached_primary_window.clone(),
                    secondary_window: item.cached_secondary_window.clone(),
                    // 历史 registry 缓存迁移时还没参与过 enrich，token_status 留空
                    // 等下次 enrich 跑完会把真实状态写进来
                    token_status: None,
                };
                quota_store_changed |=
                    quota_store::upsert_item(quota_store, migrated, current_timestamp());
            }

            if item.cached_primary_window.take().is_some() {
                registry_changed = true;
            }
            if item.cached_secondary_window.take().is_some() {
                registry_changed = true;
            }
        }

        if quota_store_changed {
            self.save_quota_store(quota_store)?;
        }
        if registry_changed {
            registry.updated_at = current_timestamp();
            self.persist_registry(registry, false)?;
        }

        Ok(())
    }

    pub(crate) fn make_status_payload(&self, state: &LoadedState) -> AppStatusPayload {
        self.make_status_payload_with_service_state(state, None)
    }

    pub(crate) fn make_status_payload_with_service_state(
        &self,
        state: &LoadedState,
        service_state: Option<AutoSwitchRuntimeState>,
    ) -> AppStatusPayload {
        let auto_switch =
            self.make_auto_switch_status_with_service_state(&state.registry, service_state);
        AppStatusPayload {
            paths: state.paths.clone(),
            last_scan_at: state.last_scan_at,
            usage_source: UsageSource::Local,
            auto_switch,
            api: ApiConfigPayload {
                proxy: state.settings.api_proxy.clone(),
            },
            api_connectivity: ApiConnectivityPayload {
                usage_status: state.active_usage_api_status.clone(),
                usage_last_error: state.active_usage_api_last_error.clone(),
            },
        }
    }

    fn make_auto_switch_status(&self, registry: &RegistryFile) -> AutoSwitchStatusPayload {
        self.make_auto_switch_status_with_service_state(registry, None)
    }

    fn make_auto_switch_status_with_service_state(
        &self,
        registry: &RegistryFile,
        service_state: Option<AutoSwitchRuntimeState>,
    ) -> AutoSwitchStatusPayload {
        let config = registry.auto_switch.clone().unwrap_or_default();
        AutoSwitchStatusPayload {
            enabled: config.enabled,
            threshold_5h_percent: config.threshold_5h_percent,
            threshold_weekly_percent: config.threshold_weekly_percent,
            service_state: service_state.unwrap_or_else(|| {
                crate::platform::daemon::check_daemon_state(&self.paths.launch_agent_path)
            }),
            service_label: "cc.xiaoduo.auto-switch".into(),
        }
    }

    fn load_registry(&self) -> Result<RegistryFile, CoreError> {
        let data = std::fs::read_to_string(&self.paths.registry_path)?;
        let registry: RegistryFile = serde_json::from_str(&data)?;
        migrate_registry(registry)
    }

    fn load_registry_or_empty(&self) -> RegistryFile {
        self.load_registry_or_empty_with_recovery().0
    }

    fn load_registry_or_empty_with_recovery(&self) -> (RegistryFile, Option<PathBuf>) {
        match self.load_registry() {
            Ok(registry) => (registry, None),
            Err(_) if self.paths.registry_path.exists() => {
                let backup_path = corrupt_backup_path(&self.paths.registry_path, "registry.json");
                let backup = std::fs::rename(&self.paths.registry_path, &backup_path)
                    .or_else(|_| {
                        std::fs::copy(&self.paths.registry_path, &backup_path).map(|_| ())
                    })
                    .ok()
                    .map(|_| backup_path);
                (empty_registry(), backup)
            }
            Err(_) => (empty_registry(), None),
        }
    }

    pub(crate) fn save_registry(&self, registry: &RegistryFile) -> Result<(), CoreError> {
        self.persist_registry(registry, true)
    }

    fn persist_registry(
        &self,
        registry: &RegistryFile,
        create_backup: bool,
    ) -> Result<(), CoreError> {
        self.paths.ensure_directories()?;

        if create_backup && self.paths.registry_path.exists() {
            let backup_name = format!("registry-{}.json", current_timestamp());
            let backup_path = self.paths.registry_backups_dir.join(backup_name);
            let _ = std::fs::copy(&self.paths.registry_path, &backup_path);
            prune_with_default_policy(&self.paths.registry_backups_dir, BackupEntryKind::File);
        }

        let mut reg = registry.clone();
        reg.schema_version = reg.schema_version.max(REGISTRY_SCHEMA_VERSION);
        if reg.auto_switch.is_none() {
            reg.auto_switch = Some(AutoSwitchConfig::default());
        }
        if reg.api.is_none() {
            reg.api = Some(ApiConfig::default());
        }

        let data = serde_json::to_string_pretty(&reg)?;
        atomic_replace_file(&self.paths.registry_path, data.as_bytes())?;
        Ok(())
    }

    pub(crate) fn save_quota_store(&self, quota_store: &QuotaStoreFile) -> Result<(), CoreError> {
        quota_store::save(&self.paths.quota_store_path, quota_store)
    }

    fn rebuild_registry_state(&self) -> Result<RegistryFile, CoreError> {
        self.paths.ensure_directories()?;
        let prev = self.load_registry().ok();
        let mut registry = RegistryFile {
            schema_version: REGISTRY_SCHEMA_VERSION,
            updated_at: current_timestamp(),
            active_account_key: None,
            items: vec![],
            auto_switch: prev
                .as_ref()
                .and_then(|r| r.auto_switch.clone())
                .or(Some(AutoSwitchConfig::default())),
            api: prev
                .as_ref()
                .and_then(|r| r.api.clone())
                .or(Some(ApiConfig::default())),
        };

        if let Ok(auth_file) = load_auth_file(&self.paths.auth_path) {
            if let Ok(snapshot) = make_auth_snapshot(&auth_file, &self.paths.auth_path) {
                let snapshot_url = self.make_snapshot_path(&snapshot.account_key);
                let _ = std::fs::copy(&self.paths.auth_path, &snapshot_url);
                let mut item = RegistryItem {
                    account_key: snapshot.account_key.clone(),
                    snapshot_path: snapshot_url.display().to_string(),
                    email: snapshot.email,
                    alias: String::new(),
                    account_name: snapshot.account_name,
                    workspace_name: snapshot.workspace_name,
                    profile_name: snapshot.profile_name,
                    plan: format!("{:?}", snapshot.plan).to_lowercase(),
                    auth_mode: format!("{:?}", snapshot.auth_mode).to_lowercase(),
                    has_active_subscription: None,
                    subscription_expires_at: None,
                    subscription_will_renew: None,
                    created_at: snapshot.created_at,
                    last_used_at: Some(current_timestamp()),
                    last_usage_at: None,
                    cached_primary_window: None,
                    cached_secondary_window: None,
                };
                carry_over_registry_state(
                    &mut item,
                    prev_item(prev.as_ref(), &snapshot.account_key),
                );
                registry.items.push(item);
                registry.active_account_key = Some(snapshot.account_key);
            }
        }

        if self.paths.snapshots_dir.exists() {
            if let Ok(entries) = std::fs::read_dir(&self.paths.snapshots_dir) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if path.extension().map_or(false, |e| e == "json") {
                        if let Ok(auth_file) = load_auth_file(&path) {
                            if let Ok(snapshot) = make_auth_snapshot(&auth_file, &path) {
                                if !registry
                                    .items
                                    .iter()
                                    .any(|i| i.account_key == snapshot.account_key)
                                {
                                    let account_key = snapshot.account_key;
                                    let mut item = RegistryItem {
                                        account_key: account_key.clone(),
                                        snapshot_path: path.display().to_string(),
                                        email: snapshot.email,
                                        alias: String::new(),
                                        account_name: snapshot.account_name,
                                        workspace_name: snapshot.workspace_name,
                                        profile_name: snapshot.profile_name,
                                        plan: format!("{:?}", snapshot.plan).to_lowercase(),
                                        auth_mode: format!("{:?}", snapshot.auth_mode)
                                            .to_lowercase(),
                                        has_active_subscription: None,
                                        subscription_expires_at: None,
                                        subscription_will_renew: None,
                                        created_at: snapshot.created_at,
                                        last_used_at: None,
                                        last_usage_at: None,
                                        cached_primary_window: None,
                                        cached_secondary_window: None,
                                    };
                                    carry_over_registry_state(
                                        &mut item,
                                        prev_item(prev.as_ref(), &account_key),
                                    );
                                    registry.items.push(item);
                                }
                            }
                        }
                    }
                }
            }
        }

        registry
            .items
            .sort_by(|a, b| a.email.to_lowercase().cmp(&b.email.to_lowercase()));
        self.save_registry(&registry)?;
        Ok(registry)
    }

    pub(crate) fn auto_switch_config(&self) -> AutoSwitchConfig {
        self.load_registry_or_empty()
            .auto_switch
            .unwrap_or_default()
    }

    fn make_snapshot_path(&self, account_key: &str) -> PathBuf {
        let safe_name = account_key
            .replace('@', "_")
            .replace('/', "_")
            .replace(':', "_");
        self.paths.snapshots_dir.join(format!("{safe_name}.json"))
    }

    fn load_settings(&self) -> XiaoduoCCSettings {
        let raw = match std::fs::read_to_string(&self.paths.settings_path) {
            Ok(s) => s,
            Err(_) => return XiaoduoCCSettings::default(),
        };
        let v: serde_json::Value = match serde_json::from_str(&raw) {
            Ok(j) => j,
            Err(_) => return XiaoduoCCSettings::default(),
        };
        serde_json::from_value(v).unwrap_or_default()
    }

    pub(crate) fn load_bootstrap_state(&self) -> BootstrapStatePayload {
        bootstrap_cache::load(&self.paths.bootstrap_cache_path)
    }

    fn update_bootstrap_state<F>(&self, apply: F) -> Result<(), CoreError>
    where
        F: FnMut(&mut BootstrapStatePayload),
    {
        self.paths.ensure_directories()?;
        bootstrap_cache::update(&self.paths.bootstrap_cache_path, apply)
    }

    pub(crate) fn store_bootstrap_snapshot_progressive(
        &self,
        payload: &CoreSnapshotPayload,
    ) -> Result<(), CoreError> {
        if bootstrap_cache::load(&self.paths.bootstrap_cache_path)
            .snapshot_progressive
            .as_ref()
            == Some(payload)
        {
            return Ok(());
        }
        self.update_bootstrap_state(|cache| {
            cache.written_at = Some(current_timestamp());
            cache.snapshot_progressive = Some(payload.clone());
        })
    }

    pub(crate) fn store_bootstrap_mcp_servers(
        &self,
        payload: &McpServerListPayload,
    ) -> Result<(), CoreError> {
        self.update_bootstrap_state(|cache| {
            cache.written_at = Some(current_timestamp());
            cache.mcp_servers = Some(payload.clone());
        })
    }

    pub(crate) fn store_bootstrap_installed_skills(
        &self,
        payload: &SkillListPayload,
    ) -> Result<(), CoreError> {
        self.update_bootstrap_state(|cache| {
            cache.written_at = Some(current_timestamp());
            cache.installed_skills = Some(payload.clone());
        })
    }

    fn save_settings(&self, settings: &XiaoduoCCSettings) -> Result<(), CoreError> {
        self.paths.ensure_directories()?;
        let data = serde_json::to_string_pretty(settings)?;
        std::fs::write(&self.paths.settings_path, data)?;
        Ok(())
    }

    pub fn get_hotspot_enabled(&self) -> bool {
        self.load_settings().hotspot.enabled
    }

    pub fn set_hotspot_enabled(&self, enabled: bool) -> Result<(), CoreError> {
        let mut settings = self.load_settings();
        settings.hotspot = HotspotConfig { enabled };
        self.save_settings(&settings)?;
        Ok(())
    }

    pub fn get_usage_refresh_interval(&self) -> String {
        normalize_usage_refresh_interval(&self.load_settings().usage_refresh_interval)
            .unwrap_or("1m")
            .to_string()
    }

    pub fn set_usage_refresh_interval(&self, interval: &str) -> Result<String, CoreError> {
        let normalized = normalize_usage_refresh_interval(interval).ok_or_else(|| {
            CoreError::InvalidData(format!("Unsupported refresh interval: {interval}"))
        })?;
        let mut settings = self.load_settings();
        let previous_settings = settings.clone();
        settings.usage_refresh_interval = normalized.to_string();
        self.save_settings(&settings)?;
        if self.auto_switch_config().enabled {
            if let Err(error) = self
                .install_auto_switch_daemon_for_interval(usage_refresh_interval_seconds(normalized))
            {
                let _ = self.save_settings(&previous_settings);
                let _ = self.install_auto_switch_daemon_for_interval(
                    usage_refresh_interval_seconds(&previous_settings.usage_refresh_interval),
                );
                return Err(error);
            }
        }
        Ok(normalized.to_string())
    }

    pub fn get_or_create_device_id(&self) -> Result<String, CoreError> {
        let mut settings = self.load_settings();
        if let Some(ref id) = settings.device_id {
            return Ok(id.clone());
        }
        let id = uuid::Uuid::new_v4().to_string();
        settings.device_id = Some(id.clone());
        self.save_settings(&settings)?;
        Ok(id)
    }

    fn resolve_daemon_binary(&self) -> Result<PathBuf, CoreError> {
        std::env::current_exe().map_err(|e| {
            CoreError::OperationFailed(format!("Failed to resolve current executable: {e}"))
        })
    }

    fn install_auto_switch_daemon_for_interval(
        &self,
        interval_seconds: u64,
    ) -> Result<(), CoreError> {
        let daemon_binary = self.resolve_daemon_binary()?;
        crate::platform::daemon::install_daemon(
            &self.paths.launch_agent_path,
            &daemon_binary,
            &self.paths.codex_home,
            interval_seconds,
        )
    }

    fn clear_auto_switch_transient_state(&self) -> Result<(), CoreError> {
        let _ = std::fs::remove_file(&self.paths.auto_switch_pending_path);
        let _ = std::fs::remove_file(&self.paths.auto_switch_snooze_path);
        Ok(())
    }
}

// ---------------------------------------------------------------------------
// Registry helpers
// ---------------------------------------------------------------------------

fn prev_item<'a>(
    registry: Option<&'a RegistryFile>,
    account_key: &str,
) -> Option<&'a RegistryItem> {
    registry.and_then(|registry| {
        registry
            .items
            .iter()
            .find(|item| item.account_key == account_key)
    })
}

fn account_display_name(item: &RegistryItem) -> String {
    item.account_name
        .as_ref()
        .filter(|value| !value.trim().is_empty())
        .or_else(|| {
            item.workspace_name
                .as_ref()
                .filter(|value| !value.trim().is_empty())
        })
        .or_else(|| {
            item.profile_name
                .as_ref()
                .filter(|value| !value.trim().is_empty())
        })
        .cloned()
        .unwrap_or_else(|| item.email.clone())
}

fn daemon_execution_not_attempted(code: &str, message: &str) -> DaemonExecutionPayload {
    DaemonExecutionPayload {
        attempted: false,
        switched: false,
        code: code.into(),
        message: message.into(),
        previous_account_key: None,
        activated_account_key: None,
        auth_backup_path: None,
        error: None,
    }
}

fn daemon_usage_refresh_not_attempted(code: &str, message: &str) -> DaemonUsageRefreshPayload {
    DaemonUsageRefreshPayload {
        attempted: false,
        code: code.into(),
        message: message.into(),
        source: "none".into(),
        reachable: false,
        fetched_at: None,
        error: None,
    }
}

fn empty_registry() -> RegistryFile {
    RegistryFile {
        schema_version: REGISTRY_SCHEMA_VERSION,
        updated_at: current_timestamp(),
        active_account_key: None,
        items: vec![],
        auto_switch: Some(AutoSwitchConfig::default()),
        api: Some(ApiConfig::default()),
    }
}

fn migrate_registry(mut registry: RegistryFile) -> Result<RegistryFile, CoreError> {
    registry.schema_version = match registry.schema_version {
        0 | 1 | REGISTRY_SCHEMA_VERSION => REGISTRY_SCHEMA_VERSION,
        other => {
            return Err(CoreError::InvalidData(format!(
                "Unsupported registry schema version: {other}"
            )));
        }
    };
    if registry.auto_switch.is_none() {
        registry.auto_switch = Some(AutoSwitchConfig::default());
    }
    if registry.api.is_none() {
        registry.api = Some(ApiConfig::default());
    }
    Ok(registry)
}

fn corrupt_backup_path(path: &Path, fallback_name: &str) -> PathBuf {
    let stamp = current_timestamp();
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or(fallback_name);
    path.with_file_name(format!("{file_name}.corrupt-{stamp}"))
}

fn safe_file_stem(value: &str) -> String {
    let mut safe = String::with_capacity(value.len().min(96));
    for ch in value.chars().take(96) {
        if ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_') {
            safe.push(ch);
        } else {
            safe.push('_');
        }
    }
    if safe.is_empty() {
        "account".into()
    } else {
        safe
    }
}

fn make_daemon_account_usage(
    item: &RegistryItem,
    quota: Option<&QuotaStoreItem>,
) -> DaemonAccountUsagePayload {
    DaemonAccountUsagePayload {
        account_key: item.account_key.clone(),
        email: item.email.clone(),
        alias: item.alias.clone(),
        captured_at: quota.map(|quota| quota.captured_at),
        primary_remaining_percent: quota
            .and_then(|quota| quota.primary_window.as_ref())
            .map(|window| window.remaining_percent),
        secondary_remaining_percent: quota
            .and_then(|quota| quota.secondary_window.as_ref())
            .map(|window| window.remaining_percent),
        token_status: quota.and_then(|quota| quota.token_status.clone()),
    }
}

fn has_any_usage_window(quota: &QuotaStoreItem) -> bool {
    quota.primary_window.is_some() || quota.secondary_window.is_some()
}

fn quota_cache_ttl_seconds(interval: &str) -> i64 {
    (usage_refresh_interval_seconds(interval) as i64 * 3).max(MIN_QUOTA_CACHE_TTL_SECONDS)
}

fn quota_is_stale(quota: &QuotaStoreItem, now: i64, ttl_seconds: i64) -> bool {
    quota.captured_at <= 0 || now.saturating_sub(quota.captured_at) > ttl_seconds
}

fn quota_crosses_threshold(
    quota: &QuotaStoreItem,
    threshold_5h: i32,
    threshold_weekly: i32,
) -> bool {
    quota
        .primary_window
        .as_ref()
        .is_some_and(|window| window.remaining_percent <= threshold_5h)
        || quota
            .secondary_window
            .as_ref()
            .is_some_and(|window| window.remaining_percent <= threshold_weekly)
}

fn quota_is_switch_candidate(
    quota: &QuotaStoreItem,
    threshold_5h: i32,
    threshold_weekly: i32,
) -> bool {
    if !has_any_usage_window(quota) {
        return false;
    }
    if quota
        .token_status
        .as_deref()
        .is_some_and(|status| !status.eq_ignore_ascii_case("ok"))
    {
        return false;
    }
    quota
        .primary_window
        .as_ref()
        .map_or(true, |window| window.remaining_percent > threshold_5h)
        && quota
            .secondary_window
            .as_ref()
            .map_or(true, |window| window.remaining_percent > threshold_weekly)
}

fn quota_candidate_score(quota: &QuotaStoreItem) -> i32 {
    quota
        .primary_window
        .as_ref()
        .map(|window| window.remaining_percent)
        .unwrap_or(100)
        .min(
            quota
                .secondary_window
                .as_ref()
                .map(|window| window.remaining_percent)
                .unwrap_or(100),
        )
}

fn carry_over_registry_state(item: &mut RegistryItem, previous: Option<&RegistryItem>) {
    let Some(previous) = previous else { return };

    if item.alias.is_empty() && !previous.alias.is_empty() {
        item.alias = previous.alias.clone();
    }
    if item.account_name.is_none() {
        item.account_name = previous.account_name.clone();
    }
    if item.workspace_name.is_none() {
        item.workspace_name = previous.workspace_name.clone();
    }
    if item.profile_name.is_none() {
        item.profile_name = previous.profile_name.clone();
    }
    if previous.has_active_subscription.is_some() {
        item.has_active_subscription = previous.has_active_subscription;
    }
    if previous.subscription_expires_at.is_some() {
        item.subscription_expires_at = previous.subscription_expires_at;
    }
    if previous.subscription_will_renew.is_some() {
        item.subscription_will_renew = previous.subscription_will_renew;
    }
    if let Some(previous_last_used_at) = previous.last_used_at {
        item.last_used_at = Some(
            item.last_used_at
                .unwrap_or(previous_last_used_at)
                .max(previous_last_used_at),
        );
    }
    if let Some(previous_last_usage_at) = previous.last_usage_at {
        item.last_usage_at = Some(
            item.last_usage_at
                .unwrap_or(previous_last_usage_at)
                .max(previous_last_usage_at),
        );
    }
    if previous.cached_primary_window.is_some() {
        item.cached_primary_window = previous.cached_primary_window.clone();
    }
    if previous.cached_secondary_window.is_some() {
        item.cached_secondary_window = previous.cached_secondary_window.clone();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn make_test_repo(label: &str) -> (Repository, PathBuf) {
        let codex_home = std::env::temp_dir().join(format!(
            "xiaoduo-cc-repository-{label}-{}-{}",
            std::process::id(),
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let mut paths = CodexPaths::from_home(codex_home.clone());
        paths.launch_agent_path = codex_home
            .join("LaunchAgents")
            .join("cc.xiaoduo.auto-switch.plist");
        let repo = Repository { paths };
        repo.paths.ensure_directories().unwrap();
        (repo, codex_home)
    }

    fn write_test_snapshot(path: &Path) -> AuthSnapshot {
        let auth = AuthFile {
            auth_mode: Some("chatgpt".into()),
            openai_api_key: None,
            tokens: AuthTokens {
                id_token: None,
                access_token: None,
                refresh_token: None,
                account_id: None,
            },
            last_refresh: Some("2026-04-06T00:00:00Z".into()),
        };
        fs::write(path, serde_json::to_string_pretty(&auth).unwrap()).unwrap();
        make_auth_snapshot(&auth, path).unwrap()
    }

    #[test]
    fn corrupt_registry_is_backed_up_before_defaulting() {
        let (repo, codex_home) = make_test_repo("corrupt-registry");
        fs::write(&repo.paths.registry_path, "{not-json").unwrap();

        let (registry, backup) = repo.load_registry_or_empty_with_recovery();

        assert!(registry.items.is_empty());
        let backup = backup.expect("corrupt registry should be backed up");
        assert!(backup.exists());
        assert!(!repo.paths.registry_path.exists());

        let _ = fs::remove_dir_all(codex_home);
    }

    fn write_test_snapshot_for_account(path: &Path, email: &str) -> AuthSnapshot {
        let auth = AuthFile {
            auth_mode: Some("chatgpt".into()),
            openai_api_key: None,
            tokens: AuthTokens {
                id_token: None,
                access_token: Some(format!("access-token-{email}")),
                refresh_token: Some(format!("refresh-token-{email}")),
                account_id: Some(email.into()),
            },
            last_refresh: Some("2026-04-06T00:00:00Z".into()),
        };
        fs::write(path, serde_json::to_string_pretty(&auth).unwrap()).unwrap();
        make_auth_snapshot(&auth, path).unwrap()
    }

    fn make_registry_item(snapshot: &AuthSnapshot, snapshot_path: &Path) -> RegistryItem {
        RegistryItem {
            account_key: snapshot.account_key.clone(),
            snapshot_path: snapshot_path.display().to_string(),
            email: snapshot.email.clone(),
            alias: String::new(),
            account_name: snapshot.account_name.clone(),
            workspace_name: snapshot.workspace_name.clone(),
            profile_name: snapshot.profile_name.clone(),
            plan: format!("{:?}", snapshot.plan).to_lowercase(),
            auth_mode: format!("{:?}", snapshot.auth_mode).to_lowercase(),
            has_active_subscription: None,
            subscription_expires_at: None,
            subscription_will_renew: None,
            created_at: snapshot.created_at,
            last_used_at: Some(snapshot.created_at),
            last_usage_at: None,
            cached_primary_window: None,
            cached_secondary_window: None,
        }
    }

    fn make_auth_snapshot_for_test(account_key: &str, email: &str) -> AuthSnapshot {
        AuthSnapshot {
            account_key: account_key.into(),
            email: email.into(),
            account_name: None,
            workspace_name: None,
            profile_name: None,
            plan: PlanType::Unknown,
            auth_mode: AuthMode::Chatgpt,
            created_at: current_timestamp(),
        }
    }

    fn quota_item_for_test(
        account_key: &str,
        primary_remaining: i32,
        secondary_remaining: i32,
    ) -> QuotaStoreItem {
        quota_item_for_test_at(
            account_key,
            primary_remaining,
            secondary_remaining,
            current_timestamp(),
        )
    }

    fn quota_item_for_test_at(
        account_key: &str,
        primary_remaining: i32,
        secondary_remaining: i32,
        captured_at: i64,
    ) -> QuotaStoreItem {
        QuotaStoreItem {
            account_key: account_key.into(),
            captured_at,
            usage_source: UsageSource::Api,
            primary_window: Some(RateLimitWindow {
                used_percent: (100 - primary_remaining) as f64,
                remaining_percent: primary_remaining,
                window_minutes: Some(300),
                resets_at: Some(1_800_000_000),
            }),
            secondary_window: Some(RateLimitWindow {
                used_percent: (100 - secondary_remaining) as f64,
                remaining_percent: secondary_remaining,
                window_minutes: Some(10_080),
                resets_at: Some(1_800_604_800),
            }),
            token_status: Some("ok".into()),
        }
    }

    fn count_files(dir: &Path) -> usize {
        fs::read_dir(dir)
            .map(|entries| entries.count())
            .unwrap_or(0)
    }

    #[test]
    fn clean_does_not_recreate_registry_backups() {
        let (repo, codex_home) = make_test_repo("clean");
        let snapshot_path = repo.paths.snapshots_dir.join("clean.json");
        let snapshot = write_test_snapshot(&snapshot_path);

        let registry = RegistryFile {
            schema_version: REGISTRY_SCHEMA_VERSION,
            updated_at: current_timestamp(),
            active_account_key: None,
            items: vec![make_registry_item(&snapshot, &snapshot_path)],
            auto_switch: Some(AutoSwitchConfig::default()),
            api: Some(ApiConfig::default()),
        };
        repo.persist_registry(&registry, false).unwrap();
        fs::write(
            repo.paths.registry_backups_dir.join("old-backup.json"),
            "{}",
        )
        .unwrap();

        let result = repo.clean().unwrap();
        assert_eq!(result.data.registry_backups_removed, 1);
        assert_eq!(count_files(&repo.paths.registry_backups_dir), 0);

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn set_api_proxy_config_persists_to_settings_and_status() {
        let (repo, codex_home) = make_test_repo("api-proxy");

        repo.set_api_proxy_config(ApiProxyMode::Manual, Some("socks5://127.0.0.1:7890".into()))
            .unwrap();

        let settings = repo.load_settings();
        assert_eq!(settings.api_proxy.mode, ApiProxyMode::Manual);
        assert_eq!(
            settings.api_proxy.url.as_deref(),
            Some("socks5://127.0.0.1:7890")
        );

        let snapshot = repo.load_snapshot_local().unwrap().data;
        assert_eq!(snapshot.status.api.proxy.mode, ApiProxyMode::Manual);
        assert_eq!(
            snapshot.status.api.proxy.url.as_deref(),
            Some("socks5://127.0.0.1:7890")
        );

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn load_snapshot_does_not_install_auto_switch_daemon() {
        let (repo, codex_home) = make_test_repo("snapshot-no-daemon-repair");
        let snapshot = write_test_snapshot_for_account(&repo.paths.auth_path, "active@example.com");

        let registry = RegistryFile {
            schema_version: REGISTRY_SCHEMA_VERSION,
            updated_at: current_timestamp(),
            active_account_key: Some(snapshot.account_key.clone()),
            items: vec![make_registry_item(&snapshot, &repo.paths.auth_path)],
            auto_switch: Some(AutoSwitchConfig {
                enabled: true,
                threshold_5h_percent: 15,
                threshold_weekly_percent: 10,
            }),
            api: Some(ApiConfig::default()),
        };
        repo.persist_registry(&registry, false).unwrap();

        assert!(!repo.paths.launch_agent_path.exists());
        let snapshot = repo.load_snapshot_local().unwrap().data;

        assert!(snapshot.status.auto_switch.enabled);
        assert!(!repo.paths.launch_agent_path.exists());

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn import_current_account_syncs_auth_into_registry() {
        let (repo, codex_home) = make_test_repo("import-current-account");
        let snapshot =
            write_test_snapshot_for_account(&repo.paths.auth_path, "imported@example.com");

        let payload = repo.import_current_account().unwrap().data;

        assert!(payload.imported);
        assert_eq!(payload.account_count, 1);
        assert_eq!(
            payload.active_account_key.as_deref(),
            Some(snapshot.account_key.as_str())
        );
        assert!(repo.paths.registry_path.exists());

        let registry = repo.load_registry().unwrap();
        assert_eq!(registry.items.len(), 1);
        assert_eq!(
            registry.active_account_key.as_deref(),
            Some(snapshot.account_key.as_str())
        );
        assert!(repo.make_snapshot_path(&snapshot.account_key).exists());

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn list_accounts_returns_active_registry_summary() {
        let (repo, codex_home) = make_test_repo("list-accounts");
        let snapshot = write_test_snapshot_for_account(&repo.paths.auth_path, "listed@example.com");
        repo.import_current_account().unwrap();

        let payload = repo.list_accounts().unwrap().data;

        assert_eq!(payload.total, 1);
        assert_eq!(
            payload.active_account_key.as_deref(),
            Some(snapshot.account_key.as_str())
        );
        assert_eq!(payload.items.len(), 1);
        assert!(payload.items[0].active);
        assert_eq!(payload.items[0].email, "listed@example.com");
        assert!(payload.items[0].snapshot_exists);
        assert_eq!(
            payload.items[0].snapshot_path,
            repo.make_snapshot_path(&snapshot.account_key)
                .display()
                .to_string()
        );

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn persist_active_usage_snapshot_updates_quota_store_and_registry() {
        let (repo, codex_home) = make_test_repo("usage-persist");
        let snapshot = write_test_snapshot(&repo.paths.auth_path);

        let stale_window = RateLimitWindow {
            used_percent: 99.0,
            remaining_percent: 1,
            window_minutes: Some(300),
            resets_at: Some(1_700_000_000),
        };
        let mut registry_item = make_registry_item(&snapshot, &repo.paths.auth_path);
        registry_item.cached_primary_window = Some(stale_window);

        let registry = RegistryFile {
            schema_version: REGISTRY_SCHEMA_VERSION,
            updated_at: current_timestamp(),
            active_account_key: Some(snapshot.account_key.clone()),
            items: vec![registry_item],
            auto_switch: Some(AutoSwitchConfig::default()),
            api: Some(ApiConfig::default()),
        };
        repo.persist_registry(&registry, false).unwrap();

        let primary = RateLimitWindow {
            used_percent: 42.0,
            remaining_percent: 58,
            window_minutes: Some(300),
            resets_at: Some(1_800_000_000),
        };
        let secondary = RateLimitWindow {
            used_percent: 11.0,
            remaining_percent: 89,
            window_minutes: Some(10_080),
            resets_at: Some(1_800_604_800),
        };

        repo.persist_active_usage_snapshot(
            &snapshot,
            Some(primary.clone()),
            Some(secondary.clone()),
            1_750_000_000,
        )
        .unwrap();

        let quota_store = quota_store::load_or_default(&repo.paths.quota_store_path);
        assert_eq!(quota_store.items.len(), 1);
        let quota_item = &quota_store.items[0];
        assert_eq!(quota_item.account_key, snapshot.account_key);
        assert_eq!(quota_item.captured_at, 1_750_000_000);
        assert_eq!(quota_item.usage_source, UsageSource::Api);
        assert_eq!(quota_item.primary_window, Some(primary));
        assert_eq!(quota_item.secondary_window, Some(secondary));
        assert_eq!(quota_item.token_status.as_deref(), Some("ok"));

        let registry = repo.load_registry().unwrap();
        let item = registry
            .items
            .iter()
            .find(|item| item.account_key == quota_item.account_key)
            .expect("registry item");
        assert_eq!(item.last_usage_at, Some(1_750_000_000));
        assert!(item.cached_primary_window.is_none());
        assert!(item.cached_secondary_window.is_none());
        assert_eq!(count_files(&repo.paths.registry_backups_dir), 0);

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn activate_account_writes_auth_backup_and_registry_state() {
        let (repo, codex_home) = make_test_repo("activate-account");
        let active = write_test_snapshot_for_account(&repo.paths.auth_path, "active@example.com");
        let candidate_path = repo.paths.snapshots_dir.join("candidate.json");
        let candidate = write_test_snapshot_for_account(&candidate_path, "candidate@example.com");

        let registry = RegistryFile {
            schema_version: REGISTRY_SCHEMA_VERSION,
            updated_at: current_timestamp(),
            active_account_key: Some(active.account_key.clone()),
            items: vec![
                make_registry_item(&active, &repo.paths.auth_path),
                make_registry_item(&candidate, &candidate_path),
            ],
            auto_switch: Some(AutoSwitchConfig::default()),
            api: Some(ApiConfig::default()),
        };
        repo.persist_registry(&registry, false).unwrap();

        let execution = repo
            .activate_account_inner(&candidate.account_key, false)
            .unwrap();

        assert!(execution.attempted);
        assert!(execution.switched);
        assert_eq!(execution.code, "activated");
        assert_eq!(
            execution.previous_account_key.as_deref(),
            Some(active.account_key.as_str())
        );
        assert_eq!(
            execution.activated_account_key.as_deref(),
            Some(candidate.account_key.as_str())
        );
        assert!(execution
            .auth_backup_path
            .as_ref()
            .is_some_and(|path| Path::new(path).exists()));

        let current_auth = load_auth_file(&repo.paths.auth_path).unwrap();
        let current_snapshot = make_auth_snapshot(&current_auth, &repo.paths.auth_path).unwrap();
        assert_eq!(current_snapshot.account_key, candidate.account_key);

        let registry = repo.load_registry().unwrap();
        assert_eq!(
            registry.active_account_key.as_deref(),
            Some(candidate.account_key.as_str())
        );
        let candidate_item = registry
            .items
            .iter()
            .find(|item| item.account_key == candidate.account_key)
            .expect("candidate item");
        assert!(candidate_item.last_used_at.is_some());
        assert_eq!(count_files(&repo.paths.auth_backups_dir), 1);

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn daemon_decision_selects_candidate_when_active_crosses_threshold() {
        let (repo, codex_home) = make_test_repo("daemon-candidate");
        let active = make_auth_snapshot_for_test("active@example.com", "active@example.com");
        let backup = make_auth_snapshot_for_test("backup@example.com", "backup@example.com");
        let active_path = repo.paths.snapshots_dir.join("active.json");
        let backup_path = repo.paths.snapshots_dir.join("backup.json");

        let registry = RegistryFile {
            schema_version: REGISTRY_SCHEMA_VERSION,
            updated_at: current_timestamp(),
            active_account_key: Some(active.account_key.clone()),
            items: vec![
                make_registry_item(&active, &active_path),
                make_registry_item(&backup, &backup_path),
            ],
            auto_switch: Some(AutoSwitchConfig {
                enabled: true,
                threshold_5h_percent: 15,
                threshold_weekly_percent: 10,
            }),
            api: Some(ApiConfig::default()),
        };
        repo.persist_registry(&registry, false).unwrap();

        let quota_store = QuotaStoreFile {
            schema_version: 1,
            updated_at: 1_750_000_000,
            items: vec![
                quota_item_for_test(&active.account_key, 8, 80),
                quota_item_for_test(&backup.account_key, 76, 70),
            ],
        };
        repo.save_quota_store(&quota_store).unwrap();

        let payload = repo
            .build_daemon_payload_with_execution(true, false)
            .unwrap()
            .data;

        assert_eq!(payload.decision.action, "switch_candidate");
        assert_eq!(payload.decision.code, "candidate_ready");
        assert_eq!(
            payload
                .decision
                .candidate_account
                .as_ref()
                .map(|account| account.account_key.as_str()),
            Some("backup@example.com")
        );
        assert_eq!(
            payload
                .decision
                .active_account
                .as_ref()
                .and_then(|account| account.primary_remaining_percent),
            Some(8)
        );

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn daemon_decision_keeps_healthy_active_account() {
        let (repo, codex_home) = make_test_repo("daemon-healthy");
        let active = make_auth_snapshot_for_test("active@example.com", "active@example.com");
        let active_path = repo.paths.snapshots_dir.join("active.json");

        let registry = RegistryFile {
            schema_version: REGISTRY_SCHEMA_VERSION,
            updated_at: current_timestamp(),
            active_account_key: Some(active.account_key.clone()),
            items: vec![make_registry_item(&active, &active_path)],
            auto_switch: Some(AutoSwitchConfig {
                enabled: true,
                threshold_5h_percent: 15,
                threshold_weekly_percent: 10,
            }),
            api: Some(ApiConfig::default()),
        };
        repo.persist_registry(&registry, false).unwrap();

        let quota_store = QuotaStoreFile {
            schema_version: 1,
            updated_at: 1_750_000_000,
            items: vec![quota_item_for_test(&active.account_key, 60, 80)],
        };
        repo.save_quota_store(&quota_store).unwrap();

        let payload = repo
            .build_daemon_payload_with_execution(true, false)
            .unwrap()
            .data;

        assert_eq!(payload.decision.action, "none");
        assert_eq!(payload.decision.code, "active_healthy");
        assert!(payload.decision.candidate_account.is_none());

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn daemon_decision_skips_switch_during_cooldown() {
        let (repo, codex_home) = make_test_repo("daemon-cooldown");
        let active = make_auth_snapshot_for_test("active@example.com", "active@example.com");
        let backup = make_auth_snapshot_for_test("backup@example.com", "backup@example.com");
        let active_path = repo.paths.snapshots_dir.join("active.json");
        let backup_path = repo.paths.snapshots_dir.join("backup.json");

        let registry = RegistryFile {
            schema_version: REGISTRY_SCHEMA_VERSION,
            updated_at: current_timestamp(),
            active_account_key: Some(active.account_key.clone()),
            items: vec![
                make_registry_item(&active, &active_path),
                make_registry_item(&backup, &backup_path),
            ],
            auto_switch: Some(AutoSwitchConfig {
                enabled: true,
                threshold_5h_percent: 15,
                threshold_weekly_percent: 10,
            }),
            api: Some(ApiConfig::default()),
        };
        repo.persist_registry(&registry, false).unwrap();
        repo.save_quota_store(&QuotaStoreFile {
            schema_version: 1,
            updated_at: current_timestamp(),
            items: vec![
                quota_item_for_test(&active.account_key, 8, 80),
                quota_item_for_test(&backup.account_key, 76, 70),
            ],
        })
        .unwrap();
        repo.write_auto_switch_cooldown(current_timestamp())
            .unwrap();

        let payload = repo
            .build_daemon_payload_with_execution(true, false)
            .unwrap()
            .data;

        assert_eq!(payload.decision.action, "none");
        assert_eq!(payload.decision.code, "cooldown");
        assert!(payload.decision.cooldown_until.is_some());
        assert!(payload.decision.candidate_account.is_none());
        assert_eq!(payload.execution.code, "decision_only");

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn daemon_decision_refreshes_when_active_quota_is_stale() {
        let (repo, codex_home) = make_test_repo("daemon-stale");
        let active = make_auth_snapshot_for_test("active@example.com", "active@example.com");
        let backup = make_auth_snapshot_for_test("backup@example.com", "backup@example.com");
        let active_path = repo.paths.snapshots_dir.join("active.json");
        let backup_path = repo.paths.snapshots_dir.join("backup.json");

        let registry = RegistryFile {
            schema_version: REGISTRY_SCHEMA_VERSION,
            updated_at: current_timestamp(),
            active_account_key: Some(active.account_key.clone()),
            items: vec![
                make_registry_item(&active, &active_path),
                make_registry_item(&backup, &backup_path),
            ],
            auto_switch: Some(AutoSwitchConfig {
                enabled: true,
                threshold_5h_percent: 15,
                threshold_weekly_percent: 10,
            }),
            api: Some(ApiConfig::default()),
        };
        repo.persist_registry(&registry, false).unwrap();

        let stale_at = current_timestamp() - quota_cache_ttl_seconds("1m") - 1;
        let quota_store = QuotaStoreFile {
            schema_version: 1,
            updated_at: current_timestamp(),
            items: vec![
                quota_item_for_test_at(&active.account_key, 8, 80, stale_at),
                quota_item_for_test(&backup.account_key, 76, 70),
            ],
        };
        repo.save_quota_store(&quota_store).unwrap();

        let payload = repo
            .build_daemon_payload_with_execution(true, false)
            .unwrap()
            .data;

        assert_eq!(payload.decision.action, "refresh");
        assert_eq!(payload.decision.code, "active_usage_stale");
        assert!(payload.decision.candidate_account.is_none());

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn activate_account_writes_cooldown_after_successful_switch() {
        let (repo, codex_home) = make_test_repo("daemon-cooldown-write");
        let active_snapshot =
            write_test_snapshot_for_account(&repo.paths.auth_path, "active@example.com");
        let backup_path = repo.paths.snapshots_dir.join("backup.json");
        let backup_snapshot = write_test_snapshot_for_account(&backup_path, "backup@example.com");

        let registry = RegistryFile {
            schema_version: REGISTRY_SCHEMA_VERSION,
            updated_at: current_timestamp(),
            active_account_key: Some(active_snapshot.account_key.clone()),
            items: vec![
                make_registry_item(&active_snapshot, &repo.paths.auth_path),
                make_registry_item(&backup_snapshot, &backup_path),
            ],
            auto_switch: Some(AutoSwitchConfig {
                enabled: true,
                threshold_5h_percent: 15,
                threshold_weekly_percent: 10,
            }),
            api: Some(ApiConfig::default()),
        };
        repo.persist_registry(&registry, false).unwrap();

        let decision = DaemonDecisionPayload {
            action: "switch_candidate".into(),
            code: "candidate_ready".into(),
            message: "test".into(),
            threshold_5h_percent: 15,
            threshold_weekly_percent: 10,
            cooldown_until: None,
            active_account: Some(DaemonAccountUsagePayload {
                account_key: active_snapshot.account_key.clone(),
                email: active_snapshot.email.clone(),
                alias: String::new(),
                captured_at: Some(current_timestamp()),
                primary_remaining_percent: Some(8),
                secondary_remaining_percent: Some(80),
                token_status: Some("ok".into()),
            }),
            candidate_account: Some(DaemonAccountUsagePayload {
                account_key: backup_snapshot.account_key.clone(),
                email: backup_snapshot.email.clone(),
                alias: String::new(),
                captured_at: Some(current_timestamp()),
                primary_remaining_percent: Some(76),
                secondary_remaining_percent: Some(70),
                token_status: Some("ok".into()),
            }),
        };

        let execution = repo.execute_auto_switch_decision_inner(&decision, false);

        assert!(execution.switched);
        assert_eq!(execution.code, "activated");
        assert!(repo.paths.auto_switch_snooze_path.exists());
        assert!(repo
            .active_auto_switch_cooldown(current_timestamp())
            .is_some());

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn daemon_run_once_appends_auto_switch_log() {
        let (repo, codex_home) = make_test_repo("daemon-log");
        let active = make_auth_snapshot_for_test("active@example.com", "active@example.com");
        let active_path = repo.paths.snapshots_dir.join("active.json");

        let registry = RegistryFile {
            schema_version: REGISTRY_SCHEMA_VERSION,
            updated_at: current_timestamp(),
            active_account_key: Some(active.account_key.clone()),
            items: vec![make_registry_item(&active, &active_path)],
            auto_switch: Some(AutoSwitchConfig {
                enabled: true,
                threshold_5h_percent: 15,
                threshold_weekly_percent: 10,
            }),
            api: Some(ApiConfig::default()),
        };
        repo.persist_registry(&registry, false).unwrap();

        let quota_store = QuotaStoreFile {
            schema_version: 1,
            updated_at: current_timestamp(),
            items: vec![quota_item_for_test(&active.account_key, 60, 80)],
        };
        repo.save_quota_store(&quota_store).unwrap();

        let payload = repo.run_daemon_once(true).unwrap().data;

        assert_eq!(payload.decision.code, "active_healthy");
        assert_eq!(payload.execution.code, "no_switch_needed");
        let log = fs::read_to_string(&repo.paths.auto_switch_log_path).unwrap();
        let line = log.lines().last().expect("log line");
        let logged: DaemonRunPayload = serde_json::from_str(line).unwrap();
        assert_eq!(logged.decision.code, "active_healthy");
        assert_eq!(logged.execution.code, "no_switch_needed");

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn load_auto_switch_log_returns_recent_entries() {
        let (repo, codex_home) = make_test_repo("daemon-log-read");
        let active = make_auth_snapshot_for_test("active@example.com", "active@example.com");
        let active_path = repo.paths.snapshots_dir.join("active.json");

        let registry = RegistryFile {
            schema_version: REGISTRY_SCHEMA_VERSION,
            updated_at: current_timestamp(),
            active_account_key: Some(active.account_key.clone()),
            items: vec![make_registry_item(&active, &active_path)],
            auto_switch: Some(AutoSwitchConfig {
                enabled: true,
                threshold_5h_percent: 15,
                threshold_weekly_percent: 10,
            }),
            api: Some(ApiConfig::default()),
        };
        repo.persist_registry(&registry, false).unwrap();
        repo.save_quota_store(&QuotaStoreFile {
            schema_version: 1,
            updated_at: current_timestamp(),
            items: vec![quota_item_for_test(&active.account_key, 60, 80)],
        })
        .unwrap();

        repo.run_daemon_once(true).unwrap();
        repo.run_daemon_once(true).unwrap();

        let payload = repo.load_auto_switch_log(Some(1)).unwrap().data;

        assert!(payload.exists);
        assert_eq!(payload.total, 2);
        assert_eq!(payload.entries.len(), 1);
        assert_eq!(payload.entries[0].decision.code, "active_healthy");
        assert_eq!(payload.entries[0].execution.code, "no_switch_needed");

        let _ = fs::remove_dir_all(codex_home);
    }

    #[test]
    fn preview_daemon_once_has_no_side_effects() {
        let (repo, codex_home) = make_test_repo("daemon-preview");
        let active = make_auth_snapshot_for_test("active@example.com", "active@example.com");
        let active_path = repo.paths.snapshots_dir.join("active.json");

        let registry = RegistryFile {
            schema_version: REGISTRY_SCHEMA_VERSION,
            updated_at: current_timestamp(),
            active_account_key: Some(active.account_key.clone()),
            items: vec![make_registry_item(&active, &active_path)],
            auto_switch: Some(AutoSwitchConfig {
                enabled: true,
                threshold_5h_percent: 15,
                threshold_weekly_percent: 10,
            }),
            api: Some(ApiConfig::default()),
        };
        repo.persist_registry(&registry, false).unwrap();
        repo.save_quota_store(&QuotaStoreFile {
            schema_version: 1,
            updated_at: current_timestamp(),
            items: vec![quota_item_for_test(&active.account_key, 60, 80)],
        })
        .unwrap();

        let payload = repo.preview_daemon_once(true).unwrap().data;

        assert_eq!(payload.usage_refresh.code, "decision_only");
        assert_eq!(payload.decision.code, "active_healthy");
        assert_eq!(payload.execution.code, "decision_only");
        assert!(!repo.paths.auto_switch_log_path.exists());

        let _ = fs::remove_dir_all(codex_home);
    }
}
