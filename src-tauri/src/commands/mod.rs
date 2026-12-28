use crate::ai::{self, AiConfig, AiConfigView, AiSuggestRequest, AiSuggestResponse};
use crate::db::Database;
use crate::reminders::{self, ReminderSettings};
use crate::sync::{self, SyncHostManager, SyncHostStatus, SyncPeerResult};
use crate::updates::{self, UpdateCheckResult, UpdateSettings};
use crate::wallpaper;
use tauri::Manager;
use crate::models::{
    AppSettings, Category, CheckIn, CreateCategoryInput, CreateCheckInInput, CreateGoalInput,
    DbStatus, Goal, GoalFilter, PeriodReflection, RescheduleGoalInput, SavePeriodReflectionInput,
    UpdateCategoryInput, UpdateGoalInput,
};
use tauri::State;

#[tauri::command]
pub fn get_db_status(db: State<'_, Database>) -> Result<DbStatus, String> {
    db.get_status()
}

#[tauri::command]
pub fn list_categories(
    db: State<'_, Database>,
    year: i32,
    include_archived: Option<bool>,
) -> Result<Vec<Category>, String> {
    db.list_categories(year, include_archived.unwrap_or(false))
}

#[tauri::command]
pub fn create_category(
    db: State<'_, Database>,
    input: CreateCategoryInput,
) -> Result<Category, String> {
    db.create_category(input)
}

#[tauri::command]
pub fn update_category(
    db: State<'_, Database>,
    input: UpdateCategoryInput,
) -> Result<Category, String> {
    db.update_category(input)
}

#[tauri::command]
pub fn reorder_categories(
    db: State<'_, Database>,
    ordered_ids: Vec<String>,
) -> Result<(), String> {
    db.reorder_categories(ordered_ids)
}

#[tauri::command]
pub fn delete_category(db: State<'_, Database>, id: String) -> Result<(), String> {
    db.delete_category(&id)
}

#[tauri::command]
pub fn list_goals(
    db: State<'_, Database>,
    filter: Option<GoalFilter>,
) -> Result<Vec<Goal>, String> {
    db.list_goals(filter.unwrap_or_default())
}

#[tauri::command]
pub fn create_goal(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    input: CreateGoalInput,
) -> Result<Goal, String> {
    let created = db.create_goal(input)?;
    reminders::refresh_mobile_schedules_quiet(&app, &db);
    Ok(created)
}

#[tauri::command]
pub fn update_goal(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    input: UpdateGoalInput,
) -> Result<Goal, String> {
    let updated = db.update_goal(input)?;
    reminders::refresh_mobile_schedules_quiet(&app, &db);
    Ok(updated)
}

#[tauri::command]
pub fn set_goal_status(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    id: String,
    status: String,
) -> Result<Goal, String> {
    let updated = db.set_goal_status(&id, &status)?;
    reminders::refresh_mobile_schedules_quiet(&app, &db);
    Ok(updated)
}

#[tauri::command]
pub fn reschedule_goal(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    input: RescheduleGoalInput,
) -> Result<Goal, String> {
    let updated = db.reschedule_goal(input)?;
    reminders::refresh_mobile_schedules_quiet(&app, &db);
    Ok(updated)
}

#[tauri::command]
pub fn delete_goal(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    id: String,
) -> Result<(), String> {
    db.delete_goal(&id)?;
    reminders::refresh_mobile_schedules_quiet(&app, &db);
    Ok(())
}

#[tauri::command]
pub fn list_check_ins(db: State<'_, Database>, goal_id: String) -> Result<Vec<CheckIn>, String> {
    db.list_check_ins(&goal_id)
}

#[tauri::command]
pub fn create_check_in(
    db: State<'_, Database>,
    input: CreateCheckInInput,
) -> Result<CheckIn, String> {
    db.create_check_in(input)
}

#[tauri::command]
pub fn delete_check_in(db: State<'_, Database>, id: String) -> Result<(), String> {
    db.delete_check_in(&id)
}

#[tauri::command]
pub fn get_period_reflection(
    db: State<'_, Database>,
    year: i32,
    month: i32,
    week: Option<i32>,
) -> Result<Option<PeriodReflection>, String> {
    db.get_period_reflection(year, month, week)
}

#[tauri::command]
pub fn save_period_reflection(
    db: State<'_, Database>,
    input: SavePeriodReflectionInput,
) -> Result<PeriodReflection, String> {
    db.save_period_reflection(input)
}

#[tauri::command]
pub fn get_settings(db: State<'_, Database>) -> Result<AppSettings, String> {
    db.get_settings()
}

#[tauri::command]
pub fn update_settings(
    db: State<'_, Database>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    db.save_settings(settings)
}

// -----------------------------------------------------------------------------
// Optional AI Companion Commands
// -----------------------------------------------------------------------------

#[tauri::command]
pub fn ai_get_config(db: State<'_, Database>) -> Result<AiConfigView, String> {
    let config = db.get_ai_config()?;
    let has_api_key = ai::has_provider_api_key(&config.external_provider);
    Ok(AiConfigView {
        config,
        has_api_key,
    })
}

#[tauri::command]
pub fn ai_save_config(
    db: State<'_, Database>,
    config: AiConfig,
) -> Result<AiConfigView, String> {
    let saved = db.save_ai_config(config)?;
    let has_api_key = ai::has_provider_api_key(&saved.external_provider);
    Ok(AiConfigView {
        config: saved,
        has_api_key,
    })
}

#[tauri::command]
pub fn ai_set_api_key(provider: String, api_key: String) -> Result<bool, String> {
    ai::set_provider_api_key(&provider, &api_key)?;
    Ok(true)
}

#[tauri::command]
pub fn ai_clear_api_key(provider: String) -> Result<bool, String> {
    ai::clear_provider_api_key(&provider)?;
    Ok(false)
}

#[tauri::command]
pub async fn ai_list_ollama_models(ollama_url: String) -> Result<Vec<String>, String> {
    ai::list_ollama_models(&ollama_url).await
}

#[tauri::command]
pub async fn ai_suggest_goals(
    db: State<'_, Database>,
    request: AiSuggestRequest,
) -> Result<AiSuggestResponse, String> {
    let config = db.get_ai_config()?;
    ai::suggest_goals(&config, &request).await
}

// -----------------------------------------------------------------------------
// Offline Journal Backup & Restore
// -----------------------------------------------------------------------------

#[tauri::command]
pub fn export_journal_backup(db: State<'_, Database>) -> Result<String, String> {
    db.export_backup_json()
}

#[tauri::command]
pub fn import_journal_backup(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    raw_json: String,
) -> Result<DbStatus, String> {
    let status = db.import_backup_json(&raw_json)?;
    reminders::refresh_mobile_schedules_quiet(&app, &db);
    Ok(status)
}

// -----------------------------------------------------------------------------
// Windows Desktop Wallpaper
// -----------------------------------------------------------------------------

#[tauri::command]
pub fn set_desktop_wallpaper(
    app: tauri::AppHandle,
    png_base64: String,
) -> Result<String, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Could not resolve app data directory: {e}"))?;
    let output_path = app_data_dir.join("morrow-wallpaper.png");
    wallpaper::save_and_apply_wallpaper(&png_base64, output_path)
}

// -----------------------------------------------------------------------------
// Local Windows Notifications (Reminders)
// -----------------------------------------------------------------------------

#[tauri::command]
pub fn get_reminder_settings(db: State<'_, Database>) -> Result<ReminderSettings, String> {
    db.get_reminder_settings()
}

#[tauri::command]
pub fn update_reminder_settings(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    settings: ReminderSettings,
) -> Result<ReminderSettings, String> {
    let saved = db.save_reminder_settings(settings)?;
    reminders::sync_mobile_schedules(&app, &db, saved.enabled)?;
    Ok(saved)
}

#[tauri::command]
pub fn send_test_reminder(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    kind: Option<String>,
    png_base64: Option<String>,
) -> Result<(), String> {
    reminders::send_preview_notification(&app, &db, kind.as_deref(), png_base64.as_deref())
}

#[tauri::command]
pub fn cache_reminder_card(
    app: tauri::AppHandle,
    kind: String,
    png_base64: String,
) -> Result<(), String> {
    reminders::save_reminder_card_png(&app, &kind, &png_base64).map(|_| ())
}

// -----------------------------------------------------------------------------
// GitHub Releases Update Checker
// -----------------------------------------------------------------------------

#[tauri::command]
pub fn get_app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub fn get_update_settings(db: State<'_, Database>) -> Result<UpdateSettings, String> {
    db.get_update_settings()
}

#[tauri::command]
pub fn update_update_settings(
    db: State<'_, Database>,
    settings: UpdateSettings,
) -> Result<UpdateSettings, String> {
    db.save_update_settings(settings)
}

#[tauri::command]
pub async fn check_for_updates(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    repo_override: Option<String>,
) -> Result<UpdateCheckResult, String> {
    let current_version = app.package_info().version.to_string();
    let saved_repo = db.get_update_settings()?.github_repo;
    let repo = match repo_override {
        Some(r) if !r.trim().is_empty() => r,
        _ if !saved_repo.trim().is_empty() => saved_repo,
        _ => updates::DEFAULT_GITHUB_REPO.to_string(),
    };
    updates::check_github_updates(&current_version, &repo).await
}

// -----------------------------------------------------------------------------
// Encrypted Local Wi-Fi Sync (Device-to-Device, Zero Cloud)
// -----------------------------------------------------------------------------

#[tauri::command]
pub fn sync_get_host_status(host: State<'_, SyncHostManager>) -> SyncHostStatus {
    host.status()
}

#[tauri::command]
pub fn sync_start_host(
    host: State<'_, SyncHostManager>,
    passphrase: Option<String>,
) -> Result<SyncHostStatus, String> {
    host.start(passphrase)
}

#[tauri::command]
pub fn sync_stop_host(host: State<'_, SyncHostManager>) -> SyncHostStatus {
    host.stop()
}

#[tauri::command]
pub async fn sync_with_peer(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    peer_url: String,
    passphrase: String,
) -> Result<SyncPeerResult, String> {
    let result = sync::sync_with_peer(&db, &peer_url, &passphrase).await?;
    reminders::refresh_mobile_schedules_quiet(&app, &db);
    Ok(result)
}
