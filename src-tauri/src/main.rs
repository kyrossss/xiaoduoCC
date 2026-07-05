#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    match std::env::args().nth(1).as_deref() {
        Some("daemon-run-once") => {
            if let Err(error) = xiaoduo_cc_lib::run_daemon_once_cli() {
                eprintln!("{error}");
                std::process::exit(1);
            }
            return;
        }
        Some("daemon-preview") => {
            if let Err(error) = xiaoduo_cc_lib::preview_daemon_once_cli() {
                eprintln!("{error}");
                std::process::exit(1);
            }
            return;
        }
        Some("usage-probe") => {
            if let Err(error) = xiaoduo_cc_lib::usage_probe_cli() {
                eprintln!("{error}");
                std::process::exit(1);
            }
            return;
        }
        Some("usage-refresh") => {
            if let Err(error) = xiaoduo_cc_lib::usage_refresh_cli() {
                eprintln!("{error}");
                std::process::exit(1);
            }
            return;
        }
        Some("image-compat-status") => {
            if let Err(error) = xiaoduo_cc_lib::image_compat_status_cli() {
                eprintln!("{error}");
                std::process::exit(1);
            }
            return;
        }
        Some("image-compat-disable") => {
            if let Err(error) = xiaoduo_cc_lib::image_compat_disable_cli() {
                eprintln!("{error}");
                std::process::exit(1);
            }
            return;
        }
        _ => {}
    }

    xiaoduo_cc_lib::run()
}
