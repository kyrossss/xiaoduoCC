use crate::core::models::{AutoSwitchRuntimeState, CoreError};
use std::path::{Path, PathBuf};

#[cfg(target_os = "macos")]
const MACOS_DAEMON_LABEL: &str = "cc.xiaoduo.auto-switch";
#[cfg(target_os = "macos")]
const LEGACY_MACOS_DAEMON_LABEL: &str = "cc.xiaoduo.legacy-auto-switch";
#[cfg(target_os = "macos")]
const LEGACY_MACOS_DAEMON_PLIST: &str = "cc.xiaoduo.legacy-auto-switch.plist";
#[cfg(target_os = "macos")]
static LEGACY_DAEMON_CLEANUP: std::sync::Once = std::sync::Once::new();

#[cfg(target_os = "macos")]
pub fn check_daemon_state(plist_path: &Path) -> AutoSwitchRuntimeState {
    cleanup_legacy_macos_daemon();
    if !plist_path.exists() {
        return AutoSwitchRuntimeState::NotInstalled;
    }
    if launchctl_label_exists(MACOS_DAEMON_LABEL) {
        AutoSwitchRuntimeState::Running
    } else {
        AutoSwitchRuntimeState::Stopped
    }
}

#[cfg(target_os = "windows")]
pub fn check_daemon_state(_plist_path: &Path) -> AutoSwitchRuntimeState {
    match query_windows_task_state("XiaoduoCCAutoSwitch") {
        Some(state) if state.eq_ignore_ascii_case("running") => AutoSwitchRuntimeState::Running,
        Some(_) => AutoSwitchRuntimeState::Stopped,
        None => AutoSwitchRuntimeState::NotInstalled,
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn check_daemon_state(_plist_path: &Path) -> AutoSwitchRuntimeState {
    AutoSwitchRuntimeState::NotInstalled
}

#[cfg(target_os = "macos")]
pub fn install_daemon(
    plist_path: &Path,
    app_binary: &Path,
    codex_home: &Path,
    interval_seconds: u64,
) -> Result<(), CoreError> {
    cleanup_legacy_macos_daemon();
    let interval_seconds = interval_seconds.max(30);
    let (stdout_path, stderr_path) = auto_switch_daemon_log_paths(codex_home);
    if let Some(parent) = stdout_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let app_binary = plist_xml_escape(&app_binary.display().to_string());
    let codex_home = plist_xml_escape(&codex_home.display().to_string());
    let stdout_path = plist_xml_escape(&stdout_path.display().to_string());
    let stderr_path = plist_xml_escape(&stderr_path.display().to_string());
    let plist_content = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>{}</string>
    <key>ProgramArguments</key>
    <array>
        <string>{}</string>
        <string>daemon-run-once</string>
    </array>
    <key>EnvironmentVariables</key>
    <dict>
        <key>CODEX_HOME</key>
        <string>{}</string>
    </dict>
    <key>StartInterval</key>
    <integer>{}</integer>
    <key>RunAtLoad</key>
    <true/>
    <key>StandardOutPath</key>
    <string>{}</string>
    <key>StandardErrorPath</key>
    <string>{}</string>
</dict>
</plist>"#,
        MACOS_DAEMON_LABEL, app_binary, codex_home, interval_seconds, stdout_path, stderr_path,
    );

    if let Some(parent) = plist_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    if plist_path.exists() {
        let _ = std::process::Command::new("launchctl")
            .args(["unload", "-w"])
            .arg(plist_path)
            .output();
    }
    std::fs::write(plist_path, plist_content)?;

    let output = std::process::Command::new("launchctl")
        .args(["load", "-w"])
        .arg(plist_path)
        .output()
        .map_err(|e| CoreError::OperationFailed(format!("launchctl load failed: {e}")))?;
    if !output.status.success() && !launchctl_label_exists(MACOS_DAEMON_LABEL) {
        return Err(CoreError::OperationFailed(format!(
            "launchctl load failed: {}{}",
            String::from_utf8_lossy(&output.stderr).trim(),
            format_stdout_suffix(&output.stdout)
        )));
    }
    if !launchctl_label_exists(MACOS_DAEMON_LABEL) {
        return Err(CoreError::OperationFailed(
            "launchctl load completed, but auto-switch service is not registered".into(),
        ));
    }

    Ok(())
}

#[cfg(target_os = "macos")]
fn auto_switch_daemon_log_paths(codex_home: &Path) -> (PathBuf, PathBuf) {
    let log_dir = codex_home.join("accounts");
    (
        log_dir.join("auto-switch-daemon.log"),
        log_dir.join("auto-switch-daemon-error.log"),
    )
}

#[cfg(target_os = "macos")]
pub fn uninstall_daemon(plist_path: &Path) -> Result<(), CoreError> {
    cleanup_legacy_macos_daemon();
    if plist_path.exists() {
        let _ = std::process::Command::new("launchctl")
            .args(["unload", "-w"])
            .arg(plist_path)
            .output();
        std::fs::remove_file(plist_path)?;
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn launchctl_label_exists(label: &str) -> bool {
    std::process::Command::new("launchctl")
        .args(["list", label])
        .output()
        .map(|output| output.status.success())
        .unwrap_or(false)
}

#[cfg(target_os = "macos")]
fn cleanup_legacy_macos_daemon() {
    LEGACY_DAEMON_CLEANUP.call_once(|| {
        if let Some(path) = legacy_macos_daemon_path() {
            if path.exists() {
                let _ = std::process::Command::new("launchctl")
                    .args(["unload", "-w"])
                    .arg(&path)
                    .output();
                let _ = std::fs::remove_file(path);
            }
        }

        let _ = std::process::Command::new("launchctl")
            .args(["remove", LEGACY_MACOS_DAEMON_LABEL])
            .output();
    });
}

#[cfg(target_os = "macos")]
fn legacy_macos_daemon_path() -> Option<PathBuf> {
    dirs::home_dir().map(|home| {
        home.join("Library")
            .join("LaunchAgents")
            .join(LEGACY_MACOS_DAEMON_PLIST)
    })
}

#[cfg(target_os = "macos")]
fn plist_xml_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

#[cfg(target_os = "macos")]
fn format_stdout_suffix(stdout: &[u8]) -> String {
    let stdout = String::from_utf8_lossy(stdout);
    let stdout = stdout.trim();
    if stdout.is_empty() {
        String::new()
    } else {
        format!(" stdout: {stdout}")
    }
}

#[cfg(target_os = "windows")]
pub fn install_daemon(
    _plist_path: &Path,
    app_binary: &Path,
    codex_home: &Path,
    _interval_seconds: u64,
) -> Result<(), CoreError> {
    let task_command = windows_task_command(app_binary, codex_home);
    let output = crate::platform::windows::background_command("schtasks")
        .args([
            "/Create",
            "/SC",
            "MINUTE",
            "/MO",
            "5",
            "/TN",
            "XiaoduoCCAutoSwitch",
            "/TR",
            &task_command,
            "/F",
        ])
        .output()
        .map_err(|e| CoreError::OperationFailed(format!("schtasks create failed: {e}")))?;
    if !output.status.success() {
        return Err(CoreError::OperationFailed(format!(
            "schtasks create failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        )));
    }
    Ok(())
}

#[cfg(target_os = "windows")]
pub fn uninstall_daemon(_plist_path: &Path) -> Result<(), CoreError> {
    let _ = crate::platform::windows::background_command("schtasks")
        .args(["/Delete", "/TN", "XiaoduoCCAutoSwitch", "/F"])
        .output();
    Ok(())
}

#[cfg(target_os = "windows")]
fn query_windows_task_state(task_name: &str) -> Option<String> {
    let powershell = crate::platform::windows::background_command("powershell")
        .args([
            "-NoProfile",
            "-Command",
            &format!(
                "(Get-ScheduledTask -TaskName '{task_name}' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty State)"
            ),
        ])
        .output()
        .ok()?;

    if powershell.status.success() {
        let stdout = String::from_utf8_lossy(&powershell.stdout);
        let value = stdout.trim();
        if !value.is_empty() {
            return Some(value.to_string());
        }
    }

    let schtasks = crate::platform::windows::background_command("schtasks")
        .args(["/Query", "/TN", task_name, "/FO", "LIST"])
        .output()
        .ok()?;

    if !schtasks.status.success() {
        return None;
    }

    let stdout = String::from_utf8_lossy(&schtasks.stdout);
    if stdout.contains("Running") {
        return Some("Running".to_string());
    }

    Some("Ready".to_string())
}

#[cfg(target_os = "windows")]
fn windows_task_command(app_binary: &Path, codex_home: &Path) -> String {
    let app_binary = windows_powershell_literal(app_binary.to_string_lossy().as_ref());
    let codex_home = windows_powershell_literal(codex_home.to_string_lossy().as_ref());
    format!(
        "powershell -NoProfile -WindowStyle Hidden -Command \"$env:CODEX_HOME='{codex_home}'; & '{app_binary}' daemon-run-once\""
    )
}

#[cfg(target_os = "windows")]
fn windows_powershell_literal(value: &str) -> String {
    value.replace('\'', "''")
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn install_daemon(
    _plist_path: &Path,
    _app_binary: &Path,
    _codex_home: &Path,
    _interval_seconds: u64,
) -> Result<(), CoreError> {
    Err(CoreError::OperationFailed(
        "Daemon not supported on this platform".to_string(),
    ))
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn uninstall_daemon(_plist_path: &Path) -> Result<(), CoreError> {
    Ok(())
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    #[test]
    fn plist_xml_escape_handles_special_characters() {
        assert_eq!(
            plist_xml_escape("/Applications/Xiaoduo & Codex<'\">/小哆CC"),
            "/Applications/Xiaoduo &amp; Codex&lt;&apos;&quot;&gt;/小哆CC"
        );
    }

    #[test]
    fn format_stdout_suffix_is_empty_for_blank_output() {
        assert_eq!(format_stdout_suffix(b" \n\t"), "");
        assert_eq!(format_stdout_suffix(b"loaded"), " stdout: loaded");
    }

    #[test]
    fn auto_switch_daemon_logs_live_under_codex_accounts() {
        let codex_home = PathBuf::from("/Users/example/.codex");
        let (stdout_path, stderr_path) = auto_switch_daemon_log_paths(&codex_home);

        assert_eq!(
            stdout_path,
            PathBuf::from("/Users/example/.codex/accounts/auto-switch-daemon.log")
        );
        assert_eq!(
            stderr_path,
            PathBuf::from("/Users/example/.codex/accounts/auto-switch-daemon-error.log")
        );
    }
}
