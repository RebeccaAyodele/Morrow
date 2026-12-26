pub mod ai;
pub mod commands;
pub mod db;
pub mod models;
pub mod reminders;
pub mod sync;
pub mod updates;
pub mod wallpaper;

use db::Database;
use sync::SyncHostManager;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Could not resolve app data directory: {e}"))?;
            let db_path = app_data_dir.join("morrow.db");
            let database = Database::open(db_path.clone())?;
            app.manage(database);
            app.manage(SyncHostManager::new(db_path));
            reminders::spawn_reminder_loop(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_db_status,
            commands::list_categories,
            commands::create_category,
            commands::update_category,
            commands::reorder_categories,
            commands::delete_category,
            commands::list_goals,
            commands::create_goal,
            commands::update_goal,
            commands::set_goal_status,
            commands::reschedule_goal,
            commands::delete_goal,
            commands::list_check_ins,
            commands::create_check_in,
            commands::delete_check_in,
            commands::get_period_reflection,
            commands::save_period_reflection,
            commands::get_settings,
            commands::update_settings,
            commands::ai_get_config,
            commands::ai_save_config,
            commands::ai_set_api_key,
            commands::ai_clear_api_key,
            commands::ai_list_ollama_models,
            commands::ai_suggest_goals,
            commands::export_journal_backup,
            commands::import_journal_backup,
            commands::set_desktop_wallpaper,
            commands::get_reminder_settings,
            commands::update_reminder_settings,
            commands::send_test_reminder,
            commands::cache_reminder_card,
            commands::get_app_version,
            commands::get_update_settings,
            commands::update_update_settings,
            commands::check_for_updates,
            commands::sync_get_host_status,
            commands::sync_start_host,
            commands::sync_stop_host,
            commands::sync_with_peer,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
