use crate::core::auth::{current_timestamp, ApiRequestContext};
use crate::core::models::{
    ApiProxyConfigPayload, ApiProxyDetectPayload, ApiProxyMode, ApiProxyTestPayload, CoreError,
    RateLimitWindow,
};
use reqwest::blocking::Client;
use reqwest::{Proxy, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

const OPENAI_CONNECTIVITY_URL: &str = "https://api.openai.com/v1/models";
/// ChatGPT backend usage endpoint. Codex CLI itself polls this (see
/// codex-rs/backend-client) with the OAuth access token to read the rolling
/// 5-hour (primary) and weekly (secondary) rate-limit windows.
const CHATGPT_USAGE_URL: &str = "https://chatgpt.com/backend-api/wham/usage";
const OPENAI_OAUTH_TOKEN_URL: &str = "https://auth.openai.com/oauth/token";
const CODEX_LOGIN_CLIENT_ID: &str = "app_EMoamEEZ73f0CkXaXp7hrann";

#[derive(Debug, Default, Clone)]
pub struct RateLimitSnapshot {
    pub primary: Option<RateLimitWindow>,
    pub secondary: Option<RateLimitWindow>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum UsageFetchErrorKind {
    AuthExpired,
    Other,
}

#[derive(Debug, Clone, PartialEq)]
pub struct UsageFetchError {
    pub kind: UsageFetchErrorKind,
    pub message: String,
}

impl UsageFetchError {
    fn auth_expired(message: impl Into<String>) -> Self {
        Self {
            kind: UsageFetchErrorKind::AuthExpired,
            message: message.into(),
        }
    }

    fn other(message: impl Into<String>) -> Self {
        Self {
            kind: UsageFetchErrorKind::Other,
            message: message.into(),
        }
    }
}

impl std::fmt::Display for UsageFetchError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct OAuthRefreshResponse {
    pub access_token: String,
    #[serde(default)]
    pub id_token: Option<String>,
    #[serde(default)]
    pub refresh_token: Option<String>,
}

/// Fetch live rate-limit windows for a ChatGPT/OAuth account. API-key accounts
/// have no such windows, so callers should only invoke this when an access
/// token is present. Returns a typed error string on any failure so the caller
/// can degrade gracefully (the meters simply show no data).
pub fn fetch_rate_limits(
    context: &ApiRequestContext,
    proxy: &ApiProxyConfigPayload,
) -> Result<RateLimitSnapshot, UsageFetchError> {
    let token = context
        .access_token
        .as_deref()
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| UsageFetchError::other("no ChatGPT access token available"))?;

    let sanitized =
        sanitize_proxy_config(proxy).map_err(|e| UsageFetchError::other(e.to_string()))?;
    let client = build_client(&sanitized).map_err(UsageFetchError::other)?;

    let response = client
        .get(CHATGPT_USAGE_URL)
        .bearer_auth(token)
        .send()
        .map_err(|e| UsageFetchError::other(e.to_string()))?;

    let status = response.status();
    if status == StatusCode::UNAUTHORIZED || status == StatusCode::FORBIDDEN {
        return Err(UsageFetchError::auth_expired(
            "access token expired or unauthorized — re-login in Codex",
        ));
    }
    if !status.is_success() {
        return Err(UsageFetchError::other(format!(
            "usage endpoint returned HTTP {status}"
        )));
    }

    let body: Value = response
        .json()
        .map_err(|e| UsageFetchError::other(e.to_string()))?;
    Ok(parse_rate_limit_snapshot(&body))
}

/// Diagnostic-only: fetch `wham/usage` and return BOTH the raw JSON body and the
/// parsed snapshot. Used by the `usage-probe` CLI so a real login can confirm
/// the exact response shape without guessing field names. Never writes anything.
pub fn probe_rate_limits(
    context: &ApiRequestContext,
    proxy: &ApiProxyConfigPayload,
) -> Result<(Value, RateLimitSnapshot), String> {
    let token = context
        .access_token
        .as_deref()
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| "no ChatGPT access token available".to_string())?;

    let sanitized = sanitize_proxy_config(proxy).map_err(|e| e.to_string())?;
    let client = build_client(&sanitized)?;

    let response = client
        .get(CHATGPT_USAGE_URL)
        .bearer_auth(token)
        .send()
        .map_err(|e| e.to_string())?;

    let status = response.status();
    if !status.is_success() {
        let body = response.text().unwrap_or_default();
        let preview: String = body.chars().take(400).collect();
        return Err(format!("usage endpoint returned HTTP {status}: {preview}"));
    }

    let body: Value = response.json().map_err(|e| e.to_string())?;
    let snapshot = parse_rate_limit_snapshot(&body);
    Ok((body, snapshot))
}

pub fn refresh_chatgpt_oauth_token(
    refresh_token: &str,
    proxy: &ApiProxyConfigPayload,
) -> Result<OAuthRefreshResponse, String> {
    let refresh_token = refresh_token.trim();
    if refresh_token.is_empty() {
        return Err("no ChatGPT refresh token available".into());
    }

    let sanitized = sanitize_proxy_config(proxy).map_err(|e| e.to_string())?;
    let client = build_client(&sanitized)?;
    let response = client
        .post(refresh_token_url())
        .form(&[
            ("grant_type", "refresh_token"),
            ("client_id", CODEX_LOGIN_CLIENT_ID),
            ("refresh_token", refresh_token),
        ])
        .send()
        .map_err(|e| e.to_string())?;

    let status = response.status();
    let body = response.text().map_err(|e| e.to_string())?;
    if !status.is_success() {
        let preview: String = body.chars().take(400).collect();
        return Err(format!(
            "OAuth token refresh returned HTTP {status}: {preview}"
        ));
    }

    parse_oauth_refresh_response(&body)
}

fn refresh_token_url() -> String {
    std::env::var("CODEX_REFRESH_TOKEN_URL_OVERRIDE")
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| OPENAI_OAUTH_TOKEN_URL.to_string())
}

fn parse_oauth_refresh_response(body: &str) -> Result<OAuthRefreshResponse, String> {
    let value: Value = serde_json::from_str(body).map_err(|e| e.to_string())?;
    let access_token = value
        .get("access_token")
        .or_else(|| value.get("accessToken"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|token| !token.is_empty())
        .ok_or_else(|| "OAuth token refresh response did not include access_token".to_string())?
        .to_string();

    Ok(OAuthRefreshResponse {
        access_token,
        id_token: value
            .get("id_token")
            .or_else(|| value.get("idToken"))
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|token| !token.is_empty())
            .map(ToOwned::to_owned),
        refresh_token: value
            .get("refresh_token")
            .or_else(|| value.get("refreshToken"))
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|token| !token.is_empty())
            .map(ToOwned::to_owned),
    })
}

fn parse_rate_limit_snapshot(body: &Value) -> RateLimitSnapshot {
    // Data lives under `rate_limit`, but tolerate a flat body too.
    let root = body.get("rate_limit").unwrap_or(body);
    RateLimitSnapshot {
        primary: parse_window(
            root.get("primary_window")
                .or_else(|| root.get("five_hour_limit"))
                .or_else(|| root.get("primary")),
        ),
        secondary: parse_window(
            root.get("secondary_window")
                .or_else(|| root.get("weekly_limit"))
                .or_else(|| root.get("secondary")),
        ),
    }
}

fn parse_window(value: Option<&Value>) -> Option<RateLimitWindow> {
    let window = value?;
    let used = window
        .get("used_percent")
        .or_else(|| window.get("usedPercent"))
        .and_then(Value::as_f64)?
        .clamp(0.0, 100.0);
    let remaining = (100.0 - used).round().clamp(0.0, 100.0) as i32;

    let window_minutes = window
        .get("window_minutes")
        .or_else(|| window.get("windowMinutes"))
        .and_then(Value::as_i64)
        .map(|m| m as i32)
        .or_else(|| {
            window
                .get("limit_window_seconds")
                .or_else(|| window.get("limitWindowSeconds"))
                .and_then(Value::as_i64)
                .map(|secs| (secs / 60) as i32)
        });

    let resets_at = window
        .get("resets_at")
        .or_else(|| window.get("resetsAt"))
        .or_else(|| window.get("reset_at"))
        .or_else(|| window.get("resetAt"))
        .and_then(Value::as_i64)
        .or_else(|| {
            window
                .get("resets_in_seconds")
                .or_else(|| window.get("resetsInSeconds"))
                .or_else(|| window.get("reset_after_seconds"))
                .or_else(|| window.get("resetAfterSeconds"))
                .and_then(Value::as_i64)
                .map(|secs| current_timestamp() + secs)
        });

    Some(RateLimitWindow {
        used_percent: used,
        remaining_percent: remaining,
        window_minutes,
        resets_at,
    })
}

pub fn sanitize_proxy_config(
    config: &ApiProxyConfigPayload,
) -> Result<ApiProxyConfigPayload, CoreError> {
    match config.mode {
        ApiProxyMode::Direct => Ok(ApiProxyConfigPayload {
            mode: ApiProxyMode::Direct,
            url: None,
        }),
        ApiProxyMode::Manual => {
            let url = config
                .url
                .as_deref()
                .map(str::trim)
                .filter(|v| !v.is_empty())
                .ok_or_else(|| {
                    CoreError::InvalidData("Manual proxy mode requires a proxy URL".into())
                })?;
            validate_proxy_scheme(url)?;
            Ok(ApiProxyConfigPayload {
                mode: ApiProxyMode::Manual,
                url: Some(url.to_string()),
            })
        }
    }
}

pub fn test_api_connectivity(
    config: &ApiProxyConfigPayload,
    context: Option<&ApiRequestContext>,
) -> ApiProxyTestPayload {
    let sanitized = match sanitize_proxy_config(config) {
        Ok(value) => value,
        Err(error) => {
            return ApiProxyTestPayload {
                code: "invalid_config".into(),
                reachable: false,
                status_code: None,
                message: error.to_string(),
            };
        }
    };

    let client = match build_client(&sanitized) {
        Ok(client) => client,
        Err(error) => {
            return ApiProxyTestPayload {
                code: "client_build_failed".into(),
                reachable: false,
                status_code: None,
                message: error,
            };
        }
    };

    let mut request = client.get(OPENAI_CONNECTIVITY_URL);
    if let Some(token) = context.and_then(ApiRequestContext::bearer_token) {
        request = request.bearer_auth(token);
    }

    match request.send() {
        Ok(response) => {
            let status = response.status();
            let reachable = is_reachable_status(status);
            ApiProxyTestPayload {
                code: if reachable { "ok" } else { "http_error" }.into(),
                reachable,
                status_code: Some(status.as_u16() as i32),
                message: format!("OpenAI API responded with HTTP {status}"),
            }
        }
        Err(error) => ApiProxyTestPayload {
            code: "network_error".into(),
            reachable: false,
            status_code: error.status().map(|status| status.as_u16() as i32),
            message: error.to_string(),
        },
    }
}

pub fn detect_api_proxy_config(context: Option<&ApiRequestContext>) -> ApiProxyDetectPayload {
    let direct = test_api_connectivity(
        &ApiProxyConfigPayload {
            mode: ApiProxyMode::Direct,
            url: None,
        },
        context,
    );
    if direct.reachable {
        return ApiProxyDetectPayload {
            found: true,
            mode: Some(ApiProxyMode::Direct),
            url: None,
            probe: direct,
        };
    }

    for url in proxy_candidates() {
        let probe = test_api_connectivity(
            &ApiProxyConfigPayload {
                mode: ApiProxyMode::Manual,
                url: Some(url.clone()),
            },
            context,
        );
        if probe.reachable {
            return ApiProxyDetectPayload {
                found: true,
                mode: Some(ApiProxyMode::Manual),
                url: Some(url),
                probe,
            };
        }
    }

    ApiProxyDetectPayload {
        found: false,
        mode: None,
        url: None,
        probe: ApiProxyTestPayload {
            code: "not_found".into(),
            reachable: false,
            status_code: direct.status_code,
            message: direct.message,
        },
    }
}

fn build_client(config: &ApiProxyConfigPayload) -> Result<Client, String> {
    let mut builder = Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent("xiaoduo-cc/1.0");

    if let ApiProxyMode::Manual = config.mode {
        let url = config
            .url
            .as_deref()
            .ok_or_else(|| "missing manual proxy URL".to_string())?;
        builder = builder.proxy(Proxy::all(url).map_err(|e| e.to_string())?);
    }

    builder.build().map_err(|e| e.to_string())
}

fn validate_proxy_scheme(url: &str) -> Result<(), CoreError> {
    let Some((scheme, rest)) = url.split_once("://") else {
        return Err(CoreError::InvalidData(format!("Invalid proxy URL: {url}")));
    };
    if rest.trim().is_empty() {
        return Err(CoreError::InvalidData(format!("Invalid proxy URL: {url}")));
    }
    match scheme.to_ascii_lowercase().as_str() {
        "http" | "https" | "socks5" | "socks5h" => Ok(()),
        _ => Err(CoreError::InvalidData(format!(
            "Unsupported proxy scheme: {scheme}"
        ))),
    }
}

fn is_reachable_status(status: StatusCode) -> bool {
    status.is_success()
        || matches!(
            status,
            StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN | StatusCode::TOO_MANY_REQUESTS
        )
}

fn proxy_candidates() -> Vec<String> {
    let mut candidates = Vec::new();
    for key in [
        "HTTPS_PROXY",
        "https_proxy",
        "HTTP_PROXY",
        "http_proxy",
        "ALL_PROXY",
        "all_proxy",
    ] {
        if let Ok(value) = std::env::var(key) {
            let trimmed = value.trim();
            if !trimmed.is_empty() && !candidates.iter().any(|v| v == trimmed) {
                candidates.push(trimmed.to_string());
            }
        }
    }
    for fallback in [
        "http://127.0.0.1:7890",
        "http://127.0.0.1:7897",
        "http://127.0.0.1:8080",
        "socks5://127.0.0.1:1080",
    ] {
        if !candidates.iter().any(|v| v == fallback) {
            candidates.push(fallback.to_string());
        }
    }
    candidates
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_nested_rate_limit_windows() {
        let body = json!({
            "rate_limit": {
                "primary_window": {
                    "used_percent": 42.4,
                    "window_minutes": 300,
                    "resets_at": 1_800_000_000
                },
                "secondary_window": {
                    "used_percent": 9.8,
                    "window_minutes": 10_080,
                    "resets_at": 1_800_604_800
                }
            }
        });

        let snapshot = parse_rate_limit_snapshot(&body);
        let primary = snapshot.primary.expect("primary window");
        let secondary = snapshot.secondary.expect("secondary window");

        assert_eq!(primary.used_percent, 42.4);
        assert_eq!(primary.remaining_percent, 58);
        assert_eq!(primary.window_minutes, Some(300));
        assert_eq!(primary.resets_at, Some(1_800_000_000));

        assert_eq!(secondary.used_percent, 9.8);
        assert_eq!(secondary.remaining_percent, 90);
        assert_eq!(secondary.window_minutes, Some(10_080));
        assert_eq!(secondary.resets_at, Some(1_800_604_800));
    }

    #[test]
    fn parses_flat_alias_and_camel_case_windows() {
        let before = current_timestamp();
        let body = json!({
            "five_hour_limit": {
                "usedPercent": 101.2,
                "windowMinutes": 300,
                "resetsInSeconds": 60
            },
            "weekly_limit": {
                "used_percent": -5.0,
                "resets_at": 1_800_604_800
            }
        });

        let snapshot = parse_rate_limit_snapshot(&body);
        let primary = snapshot.primary.expect("primary window");
        let secondary = snapshot.secondary.expect("secondary window");

        assert_eq!(primary.used_percent, 100.0);
        assert_eq!(primary.remaining_percent, 0);
        assert_eq!(primary.window_minutes, Some(300));
        assert!(primary.resets_at.is_some_and(|value| value >= before + 60));

        assert_eq!(secondary.used_percent, 0.0);
        assert_eq!(secondary.remaining_percent, 100);
        assert_eq!(secondary.resets_at, Some(1_800_604_800));
    }

    #[test]
    fn parses_real_wham_usage_window_fields() {
        let body = json!({
            "rate_limit": {
                "primary_window": {
                    "limit_window_seconds": 18_000,
                    "reset_after_seconds": 7_687,
                    "reset_at": 1_783_075_865,
                    "used_percent": 79
                },
                "secondary_window": {
                    "limit_window_seconds": 604_800,
                    "reset_at": 1_783_567_972,
                    "used_percent": 65
                }
            }
        });

        let snapshot = parse_rate_limit_snapshot(&body);
        let primary = snapshot.primary.expect("primary window");
        let secondary = snapshot.secondary.expect("secondary window");

        assert_eq!(primary.used_percent, 79.0);
        assert_eq!(primary.remaining_percent, 21);
        assert_eq!(primary.window_minutes, Some(300));
        assert_eq!(primary.resets_at, Some(1_783_075_865));

        assert_eq!(secondary.used_percent, 65.0);
        assert_eq!(secondary.remaining_percent, 35);
        assert_eq!(secondary.window_minutes, Some(10_080));
        assert_eq!(secondary.resets_at, Some(1_783_567_972));
    }

    #[test]
    fn ignores_windows_without_usage_percent() {
        let body = json!({
            "rate_limit": {
                "primary_window": {
                    "resets_at": 1_800_000_000
                },
                "secondary_window": null
            }
        });

        let snapshot = parse_rate_limit_snapshot(&body);

        assert!(snapshot.primary.is_none());
        assert!(snapshot.secondary.is_none());
    }

    #[test]
    fn parses_oauth_refresh_response_with_snake_case_fields() {
        let response = parse_oauth_refresh_response(
            r#"{
                "access_token": " new-access ",
                "id_token": " new-id ",
                "refresh_token": " new-refresh "
            }"#,
        )
        .unwrap();

        assert_eq!(response.access_token, "new-access");
        assert_eq!(response.id_token.as_deref(), Some("new-id"));
        assert_eq!(response.refresh_token.as_deref(), Some("new-refresh"));
    }

    #[test]
    fn parses_oauth_refresh_response_with_camel_case_fields() {
        let response = parse_oauth_refresh_response(
            r#"{
                "accessToken": "new-access",
                "idToken": "new-id",
                "refreshToken": "new-refresh"
            }"#,
        )
        .unwrap();

        assert_eq!(response.access_token, "new-access");
        assert_eq!(response.id_token.as_deref(), Some("new-id"));
        assert_eq!(response.refresh_token.as_deref(), Some("new-refresh"));
    }

    #[test]
    fn rejects_oauth_refresh_response_without_access_token() {
        let error = parse_oauth_refresh_response(r#"{"refresh_token":"new-refresh"}"#)
            .expect_err("missing access token should fail");

        assert!(error.contains("access_token"));
    }
}
