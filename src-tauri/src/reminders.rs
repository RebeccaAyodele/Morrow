use crate::db::Database;
use base64::Engine;
use chrono::{Datelike, Local, NaiveDateTime, Timelike, Weekday};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;
#[cfg(mobile)]
use tauri_plugin_notification::{PermissionState, Schedule, ScheduleInterval};

#[cfg(mobile)]
const MOBILE_DAILY_NOTIFICATION_ID: i32 = 4101;
#[cfg(mobile)]
const MOBILE_WEEKLY_NOTIFICATION_ID: i32 = 4102;
#[cfg(mobile)]
const MOBILE_MONTHLY_NOTIFICATION_ID: i32 = 4103;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReminderSettings {
    pub enabled: bool,
    pub morning_time: String, // "HH:MM" in 24-hour local time, default "08:30"
    pub daily_enabled: bool,
    pub weekly_enabled: bool,
    pub monthly_enabled: bool,
    pub last_daily_date: Option<String>,
    pub last_weekly_key: Option<String>,
    pub last_monthly_key: Option<String>,
}

impl Default for ReminderSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            morning_time: "08:30".to_string(),
            daily_enabled: true,
            weekly_enabled: true,
            monthly_enabled: true,
            last_daily_date: None,
            last_weekly_key: None,
            last_monthly_key: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ReminderKind {
    Daily,
    Weekly,
    Monthly,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DueNotification {
    pub kind: ReminderKind,
    pub title: String,
    pub line1: String,
    pub line2: String,
}

const MONTH_NAMES: [&str; 12] = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
];

const SHORT_MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

fn parse_hhmm(time_str: &str) -> (u32, u32) {
    let parts: Vec<&str> = time_str.trim().split(':').collect();
    if parts.len() == 2 {
        if let (Ok(h), Ok(m)) = (parts[0].parse::<u32>(), parts[1].parse::<u32>()) {
            if h < 24 && m < 60 {
                return (h, m);
            }
        }
    }
    (8, 30)
}

pub fn week_of_month(day: u32) -> i32 {
    (((day.saturating_sub(1)) / 7) + 1).min(5) as i32
}

fn summarize_items(items: &[String], empty_hint: &str) -> (String, String) {
    if items.is_empty() {
        return (empty_hint.to_string(), String::new());
    }

    let first_two: Vec<String> = items
        .iter()
        .take(2)
        .map(|t| format!("• {}", t.trim()))
        .collect();
    let line1 = first_two.join("   ");

    let line2 = if items.len() == 3 {
        format!("• {}", items[2].trim())
    } else if items.len() > 3 {
        let remaining = items.len() - 3;
        format!("• {}  (+{remaining} more in Morrow)", items[2].trim())
    } else {
        String::new()
    };

    (line1, line2)
}

/// Evaluates which local reminders (daily morning, Monday new week, 1st-of-month new month)
/// are due at `now`, updating deduplication stamps so no reminder ever fires twice.
pub fn evaluate_due_reminders(
    settings: &mut ReminderSettings,
    now: NaiveDateTime,
    today_tasks: &[String],
    week_goals: &[String],
    month_objectives: &[String],
) -> Vec<DueNotification> {
    if !settings.enabled {
        return Vec::new();
    }

    let (target_hour, target_min) = parse_hhmm(&settings.morning_time);
    let current_mins = now.hour() * 60 + now.minute();
    let target_mins = target_hour * 60 + target_min;

    if current_mins < target_mins {
        return Vec::new();
    }

    let mut due = Vec::new();
    let date_key = format!("{:04}-{:02}-{:02}", now.year(), now.month(), now.day());
    let month_key = format!("{:04}-{:02}", now.year(), now.month());
    let iso_week = now.iso_week();
    let week_key = format!("{:04}-W{:02}", iso_week.year(), iso_week.week());

    let month_name = MONTH_NAMES
        .get((now.month() as usize).saturating_sub(1))
        .copied()
        .unwrap_or("this month");
    let short_month = SHORT_MONTHS
        .get((now.month() as usize).saturating_sub(1))
        .copied()
        .unwrap_or("Today");
    let wom = week_of_month(now.day());

    // 1. New Month reminder (1st of the month)
    if settings.monthly_enabled
        && now.day() == 1
        && settings.last_monthly_key.as_deref() != Some(month_key.as_str())
    {
        let (line1, line2) = summarize_items(
            month_objectives,
            &format!(
                "A fresh month begins! Check last month's Wrapped and pin your {month_name} steps."
            ),
        );
        due.push(DueNotification {
            kind: ReminderKind::Monthly,
            title: format!("Welcome to {month_name} — Morrow"),
            line1,
            line2,
        });
        settings.last_monthly_key = Some(month_key);
    }

    // 2. New Week reminder (Monday morning)
    if settings.weekly_enabled
        && now.weekday() == Weekday::Mon
        && settings.last_weekly_key.as_deref() != Some(week_key.as_str())
    {
        let (line1, line2) = summarize_items(
            week_goals,
            "Start the week gently: review last week's Wrapped and jot down your weekly goals.",
        );
        due.push(DueNotification {
            kind: ReminderKind::Weekly,
            title: format!("This Week in Morrow · {short_month} Week {wom}"),
            line1,
            line2,
        });
        settings.last_weekly_key = Some(week_key);
    }

    // 3. Daily morning reminder
    if settings.daily_enabled && settings.last_daily_date.as_deref() != Some(date_key.as_str()) {
        let (title, line1, line2) = if !today_tasks.is_empty() {
            let (l1, l2) = summarize_items(today_tasks, "");
            (
                format!(
                    "Today in Morrow · {short_month} {} ({} left)",
                    now.day(),
                    today_tasks.len()
                ),
                l1,
                l2,
            )
        } else if !week_goals.is_empty() {
            let (l1, l2) = summarize_items(week_goals, "");
            (
                format!(
                    "Today in Morrow · {short_month} {} (Week {wom} focus)",
                    now.day()
                ),
                l1,
                l2,
            )
        } else {
            (
                format!("Good Morning · {short_month} {} — Morrow", now.day()),
                "Open your Morrow journal whenever you're ready to plan today.".to_string(),
                String::new(),
            )
        };
        due.push(DueNotification {
            kind: ReminderKind::Daily,
            title,
            line1,
            line2,
        });
        settings.last_daily_date = Some(date_key);
    }

    due
}

fn reminder_card_path(app: &AppHandle, kind: &str) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Could not resolve app data folder: {e}"))?;
    let filename = match kind {
        "week" => "reminder-week.png",
        _ => "reminder-today.png",
    };
    Ok(dir.join(filename))
}

pub fn save_reminder_card_png(
    app: &AppHandle,
    kind: &str,
    png_base64: &str,
) -> Result<PathBuf, String> {
    let cleaned = png_base64
        .trim()
        .strip_prefix("data:image/png;base64,")
        .unwrap_or(png_base64.trim());
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(cleaned)
        .map_err(|e| format!("Invalid reminder card image data: {e}"))?;
    if bytes.len() < 8 || &bytes[..8] != b"\x89PNG\r\n\x1a\n" {
        return Err("Reminder card image must be a valid PNG.".to_string());
    }
    let path = reminder_card_path(app, kind)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to prepare reminder image folder: {e}"))?;
    }
    fs::write(&path, bytes).map_err(|e| format!("Failed to save reminder card PNG: {e}"))?;
    Ok(path)
}

fn show_notification_with_image(
    app: &AppHandle,
    title: &str,
    line1: &str,
    line2: &str,
    _hero_image: Option<&Path>,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        use tauri_winrt_notification::Toast;

        let app_id: &str = if tauri::is_dev() {
            Toast::POWERSHELL_APP_ID
        } else {
            app.config().identifier.as_str()
        };

        let mut toast = Toast::new(app_id).title(title);
        if !line1.trim().is_empty() {
            toast = toast.text1(line1);
        }
        if !line2.trim().is_empty() {
            toast = toast.text2(line2);
        }
        if let Some(img) = _hero_image {
            if img.exists() {
                toast = toast.hero(img, "Morrow journal card");
            }
        }
        if toast.show().is_ok() {
            return Ok(());
        }
    }

    #[cfg(mobile)]
    {
        ensure_mobile_notification_permission(app, true)?;
    }

    let body = if line2.trim().is_empty() {
        line1.to_string()
    } else {
        format!("{line1}\n{line2}")
    };

    #[allow(unused_mut)]
    let mut builder = app
        .notification()
        .builder()
        .title(title)
        .body(&body)
        .auto_cancel();

    #[cfg(mobile)]
    {
        builder = builder.large_body(&body);
    }

    builder
        .show()
        .map_err(|e| format!("Could not display local notification: {e}"))
}

#[cfg(mobile)]
fn ensure_mobile_notification_permission(
    app: &AppHandle,
    prompt_user: bool,
) -> Result<bool, String> {
    let state = app
        .notification()
        .permission_state()
        .map_err(|e| format!("Could not check notification permission: {e}"))?;
    if state == PermissionState::Granted {
        return Ok(true);
    }
    if !prompt_user {
        return Ok(false);
    }
    let next = app
        .notification()
        .request_permission()
        .map_err(|e| format!("Could not request notification permission: {e}"))?;
    if next == PermissionState::Granted {
        Ok(true)
    } else {
        Err(
            "Notification permission was denied. Enable notifications for Morrow in Android Settings."
                .to_string(),
        )
    }
}

/// Registers (or clears) native Android scheduled notifications using AlarmManager
/// so daily, weekly (Monday), and monthly (1st) reminders still fire when Morrow is closed.
pub fn sync_mobile_schedules(
    app: &AppHandle,
    db: &Database,
    prompt_permission: bool,
) -> Result<(), String> {
    #[cfg(not(mobile))]
    {
        let _ = (app, db, prompt_permission);
        Ok(())
    }

    #[cfg(mobile)]
    {
        let settings = db.get_reminder_settings()?;
        let _ = app.notification().cancel(vec![
            MOBILE_DAILY_NOTIFICATION_ID,
            MOBILE_WEEKLY_NOTIFICATION_ID,
            MOBILE_MONTHLY_NOTIFICATION_ID,
        ]);

        if !settings.enabled {
            return Ok(());
        }

        let granted = ensure_mobile_notification_permission(app, prompt_permission)?;
        if !granted {
            return Ok(());
        }

        let (hour, minute) = parse_hhmm(&settings.morning_time);
        let now = Local::now().naive_local();
        let today_iso = format!("{:04}-{:02}-{:02}", now.year(), now.month(), now.day());
        let wom = week_of_month(now.day());

        let today_tasks = db
            .list_active_daily_task_titles(&today_iso)
            .unwrap_or_default();
        let week_goals = db
            .list_active_weekly_goal_titles(now.year(), now.month() as i32, wom)
            .unwrap_or_default();
        let month_objectives = db
            .list_active_monthly_objective_titles(now.year(), now.month() as i32)
            .unwrap_or_default();

        if settings.daily_enabled {
            let (title, lines): (String, Vec<String>) = if !today_tasks.is_empty() {
                (
                    format!("Today in Morrow ({} left)", today_tasks.len()),
                    today_tasks
                        .iter()
                        .take(5)
                        .map(|t| format!("• {}", t.trim()))
                        .collect(),
                )
            } else if !week_goals.is_empty() {
                (
                    "Good Morning · Morrow".to_string(),
                    week_goals
                        .iter()
                        .take(5)
                        .map(|t| format!("• {}", t.trim()))
                        .collect(),
                )
            } else {
                (
                    "Good Morning · Morrow".to_string(),
                    vec![
                        "Open your Morrow notebook whenever you're ready to plan today."
                            .to_string(),
                    ],
                )
            };

            let summary_body = lines.first().cloned().unwrap_or_default();
            let mut builder = app
                .notification()
                .builder()
                .id(MOBILE_DAILY_NOTIFICATION_ID)
                .title(&title)
                .body(&summary_body)
                .auto_cancel()
                .schedule(Schedule::Interval {
                    interval: ScheduleInterval {
                        hour: Some(hour as u8),
                        minute: Some(minute as u8),
                        second: Some(0),
                        ..Default::default()
                    },
                    allow_while_idle: true,
                });

            if lines.len() > 1 {
                for line in &lines {
                    builder = builder.inbox_line(line);
                }
                builder = builder.summary("Morrow daily reminder");
            } else {
                builder = builder.large_body(&summary_body);
            }

            builder
                .show()
                .map_err(|e| format!("Could not schedule daily reminder: {e}"))?;
        }

        if settings.weekly_enabled {
            let lines: Vec<String> = if !week_goals.is_empty() {
                week_goals
                    .iter()
                    .take(5)
                    .map(|t| format!("• {}", t.trim()))
                    .collect()
            } else {
                vec!["Start the week gently: review last week's Wrapped and jot down your weekly goals.".to_string()]
            };
            let summary_body = lines.first().cloned().unwrap_or_default();
            let mut builder = app
                .notification()
                .builder()
                .id(MOBILE_WEEKLY_NOTIFICATION_ID)
                .title("New Week in Morrow")
                .body(&summary_body)
                .auto_cancel()
                .schedule(Schedule::Interval {
                    interval: ScheduleInterval {
                        weekday: Some(2), // 1 = Sunday, 2 = Monday
                        hour: Some(hour as u8),
                        minute: Some(minute as u8),
                        second: Some(0),
                        ..Default::default()
                    },
                    allow_while_idle: true,
                });

            if lines.len() > 1 {
                for line in &lines {
                    builder = builder.inbox_line(line);
                }
                builder = builder.summary("Morrow weekly reminder");
            } else {
                builder = builder.large_body(&summary_body);
            }

            builder
                .show()
                .map_err(|e| format!("Could not schedule weekly reminder: {e}"))?;
        }

        if settings.monthly_enabled {
            let lines: Vec<String> = if !month_objectives.is_empty() {
                month_objectives
                    .iter()
                    .take(5)
                    .map(|t| format!("• {}", t.trim()))
                    .collect()
            } else {
                vec![
                    "A fresh month begins! Check last month's Wrapped and pin your monthly steps."
                        .to_string(),
                ]
            };
            let summary_body = lines.first().cloned().unwrap_or_default();
            let mut builder = app
                .notification()
                .builder()
                .id(MOBILE_MONTHLY_NOTIFICATION_ID)
                .title("New Month in Morrow")
                .body(&summary_body)
                .auto_cancel()
                .schedule(Schedule::Interval {
                    interval: ScheduleInterval {
                        day: Some(1),
                        hour: Some(hour as u8),
                        minute: Some(minute as u8),
                        second: Some(0),
                        ..Default::default()
                    },
                    allow_while_idle: true,
                });

            if lines.len() > 1 {
                for line in &lines {
                    builder = builder.inbox_line(line);
                }
                builder = builder.summary("Morrow monthly reminder");
            } else {
                builder = builder.large_body(&summary_body);
            }

            builder
                .show()
                .map_err(|e| format!("Could not schedule monthly reminder: {e}"))?;
        }

        Ok(())
    }
}

/// Silently refreshes Android scheduled notifications after goal edits or Wi-Fi sync
/// without prompting for permission if the user hasn't enabled notifications yet.
pub fn refresh_mobile_schedules_quiet(app: &AppHandle, db: &Database) {
    #[cfg(mobile)]
    {
        let _ = sync_mobile_schedules(app, db, false);
    }
    #[cfg(not(mobile))]
    {
        let _ = (app, db);
    }
}

pub fn send_preview_notification(
    app: &AppHandle,
    db: &Database,
    kind: Option<&str>,
    png_base64: Option<&str>,
) -> Result<(), String> {
    let mode = match kind {
        Some("week") => "week",
        _ => "today",
    };

    let saved_img = match png_base64 {
        Some(b64) if !b64.trim().is_empty() => Some(save_reminder_card_png(app, mode, b64)?),
        _ => reminder_card_path(app, mode).ok().filter(|p| p.exists()),
    };

    let now = Local::now().naive_local();
    let today_iso = format!("{:04}-{:02}-{:02}", now.year(), now.month(), now.day());
    let short_month = SHORT_MONTHS
        .get((now.month() as usize).saturating_sub(1))
        .copied()
        .unwrap_or("Today");
    let wom = week_of_month(now.day());

    let (title, line1, line2) = if mode == "week" {
        let week_goals = db
            .list_active_weekly_goal_titles(now.year(), now.month() as i32, wom)
            .unwrap_or_default();
        let (l1, l2) = summarize_items(
            &week_goals,
            "No weekly goals pinned for this week yet — open Morrow to jot a few down.",
        );
        let title = if week_goals.is_empty() {
            format!("This Week in Morrow · {short_month} Week {wom}")
        } else {
            format!(
                "This Week in Morrow · {short_month} Week {wom} ({} active)",
                week_goals.len()
            )
        };
        (title, l1, l2)
    } else {
        let today_tasks = db
            .list_active_daily_task_titles(&today_iso)
            .unwrap_or_default();
        if !today_tasks.is_empty() {
            let (l1, l2) = summarize_items(&today_tasks, "");
            (
                format!(
                    "Today in Morrow · {short_month} {} ({} left)",
                    now.day(),
                    today_tasks.len()
                ),
                l1,
                l2,
            )
        } else {
            let week_goals = db
                .list_active_weekly_goal_titles(now.year(), now.month() as i32, wom)
                .unwrap_or_default();
            let (l1, l2) = summarize_items(
                &week_goals,
                "Nothing pinned for today yet — open Morrow to plan your day.",
            );
            (
                format!("Today in Morrow · {short_month} {}", now.day()),
                l1,
                l2,
            )
        }
    };

    show_notification_with_image(app, &title, &line1, &line2, saved_img.as_deref())
}

pub fn spawn_reminder_loop(app: AppHandle) {
    #[cfg(mobile)]
    {
        std::thread::spawn(move || {
            // Brief pause so the Android activity & WebView finish loading before requesting permission
            std::thread::sleep(Duration::from_secs(3));
            if let Some(db) = app.try_state::<Database>() {
                let _ = sync_mobile_schedules(&app, &db, true);
            }
        });
    }

    #[cfg(not(mobile))]
    {
        std::thread::spawn(move || {
            // Brief initial pause so the window settles cleanly on launch
            std::thread::sleep(Duration::from_secs(6));

            loop {
                check_and_fire_once(&app);
                std::thread::sleep(Duration::from_secs(60));
            }
        });
    }
}

#[cfg(not(mobile))]
fn check_and_fire_once(app: &AppHandle) {
    let Some(db) = app.try_state::<Database>() else {
        return;
    };

    let Ok(mut settings) = db.get_reminder_settings() else {
        return;
    };

    if !settings.enabled {
        return;
    }

    let now = Local::now().naive_local();
    let today_iso = format!("{:04}-{:02}-{:02}", now.year(), now.month(), now.day());
    let wom = week_of_month(now.day());
    let today_tasks = db
        .list_active_daily_task_titles(&today_iso)
        .unwrap_or_default();
    let week_goals = db
        .list_active_weekly_goal_titles(now.year(), now.month() as i32, wom)
        .unwrap_or_default();
    let month_objectives = db
        .list_active_monthly_objective_titles(now.year(), now.month() as i32)
        .unwrap_or_default();

    let due = evaluate_due_reminders(
        &mut settings,
        now,
        &today_tasks,
        &week_goals,
        &month_objectives,
    );
    if due.is_empty() {
        return;
    }

    // Persist deduplication stamps first so a notification failure never causes an infinite loop
    let _ = db.save_reminder_settings(settings);

    for item in due {
        let hero = match item.kind {
            ReminderKind::Daily => reminder_card_path(app, "today").ok().filter(|p| p.exists()),
            ReminderKind::Weekly | ReminderKind::Monthly => {
                reminder_card_path(app, "week").ok().filter(|p| p.exists())
            }
        };
        let _ = show_notification_with_image(
            app,
            &item.title,
            &item.line1,
            &item.line2,
            hero.as_deref(),
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDate;

    #[test]
    fn respects_morning_time_and_deduplicates_daily_reminders() {
        let mut settings = ReminderSettings::default();
        let tasks = vec![
            "Read 20 pages".to_string(),
            "Morning stretch".to_string(),
            "Review monthly budget".to_string(),
        ];

        let before_time = NaiveDate::from_ymd_opt(2026, 12, 24)
            .unwrap()
            .and_hms_opt(8, 29, 0)
            .unwrap();
        assert!(evaluate_due_reminders(&mut settings, before_time, &tasks, &[], &[]).is_empty());

        let at_time = NaiveDate::from_ymd_opt(2026, 12, 24)
            .unwrap()
            .and_hms_opt(8, 30, 0)
            .unwrap();
        let due = evaluate_due_reminders(&mut settings, at_time, &tasks, &[], &[]);
        assert_eq!(due.len(), 1);
        assert!(due[0].title.contains("3 left"));
        assert!(due[0].line1.contains("Read 20 pages"));
        assert!(due[0].line2.contains("Review monthly budget"));

        // Running again later the same morning must not fire twice
        let later = NaiveDate::from_ymd_opt(2026, 12, 24)
            .unwrap()
            .and_hms_opt(9, 15, 0)
            .unwrap();
        assert!(evaluate_due_reminders(&mut settings, later, &tasks, &[], &[]).is_empty());
    }

    #[test]
    fn fires_monthly_weekly_and_daily_on_monday_first_of_month() {
        // June 1, 2026 is a Monday AND the 1st of the month!
        let mut settings = ReminderSettings::default();
        let tasks = vec!["Plan June priorities".to_string()];
        let week_goals = vec!["Ship portfolio refresh".to_string()];
        let month_objs = vec!["Finish online course".to_string()];

        let mon_first = NaiveDate::from_ymd_opt(2026, 6, 1)
            .unwrap()
            .and_hms_opt(9, 0, 0)
            .unwrap();
        let due =
            evaluate_due_reminders(&mut settings, mon_first, &tasks, &week_goals, &month_objs);
        assert_eq!(due.len(), 3);
        assert!(due[0].title.contains("June"));
        assert!(due[0].line1.contains("Finish online course"));
        assert!(due[1].title.contains("This Week"));
        assert!(due[1].line1.contains("Ship portfolio refresh"));
        assert!(due[2].title.contains("1 left"));
        assert!(due[2].line1.contains("Plan June priorities"));

        // Re-running must fire 0
        assert!(
            evaluate_due_reminders(&mut settings, mon_first, &tasks, &week_goals, &month_objs)
                .is_empty()
        );
    }
}
