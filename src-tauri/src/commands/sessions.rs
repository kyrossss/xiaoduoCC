use crate::core::auth::current_timestamp;
use crate::core::models::*;
use crate::core::repository::Repository;
use crate::core::sessions;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;

#[tauri::command]
pub fn load_recent_sessions(
    repo: State<'_, Mutex<Repository>>,
    limit: Option<u32>,
) -> Result<CoreEnvelope<RecentSessionsPayload>, String> {
    let repo = repo.lock().map_err(|e| e.to_string())?;
    let paths = repo.paths();
    let lim = limit.unwrap_or(6).clamp(1, 50) as usize;
    let (items, total) =
        sessions::load_recent_sessions(&paths.sessions_dir, lim).map_err(|e| e.to_string())?;
    Ok(CoreEnvelope::ok(RecentSessionsPayload {
        total: total as i32,
        sessions_dir: paths.sessions_dir.display().to_string(),
        sessions_exists: paths.sessions_dir.exists(),
        last_scan_at: current_timestamp(),
        items,
    }))
}

#[tauri::command]
pub fn load_session_detail(
    repo: State<'_, Mutex<Repository>>,
    path: String,
) -> Result<CoreEnvelope<SessionDetailPayload>, String> {
    let repo = repo.lock().map_err(|e| e.to_string())?;
    let paths = repo.paths();
    let detail = sessions::load_session_detail(&paths.sessions_dir, &PathBuf::from(path))
        .map_err(|e| e.to_string())?;
    Ok(CoreEnvelope::ok(detail))
}
