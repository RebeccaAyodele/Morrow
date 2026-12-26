use chrono::Datelike;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: String,
    pub year: i32,
    pub name: String,
    pub description: Option<String>,
    pub sort_order: i32,
    pub paper_style: Option<String>,
    pub archived_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCategoryInput {
    pub year: i32,
    pub name: String,
    pub description: Option<String>,
    pub paper_style: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCategoryInput {
    pub id: String,
    pub name: Option<String>,
    pub description: Option<String>,
    pub paper_style: Option<String>,
    pub archived: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Goal {
    pub id: String,
    pub category_id: Option<String>,
    pub parent_id: Option<String>,
    pub level: String,
    pub title: String,
    pub notes: Option<String>,
    pub status: String,
    pub target_year: Option<i32>,
    pub target_month: Option<i32>,
    pub target_week: Option<i32>,
    pub target_date: Option<String>,
    pub sort_order: i32,
    pub completed_at: Option<String>,
    pub abandoned_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoalFilter {
    pub category_id: Option<String>,
    pub parent_id: Option<String>,
    pub level: Option<String>,
    pub target_year: Option<i32>,
    pub target_month: Option<i32>,
    pub target_week: Option<i32>,
    pub target_date: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateGoalInput {
    pub category_id: Option<String>,
    pub parent_id: Option<String>,
    pub level: String,
    pub title: String,
    pub notes: Option<String>,
    pub target_year: Option<i32>,
    pub target_month: Option<i32>,
    pub target_week: Option<i32>,
    pub target_date: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateGoalInput {
    pub id: String,
    pub title: Option<String>,
    pub notes: Option<String>,
    pub category_id: Option<String>,
    pub parent_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RescheduleGoalInput {
    pub id: String,
    pub target_year: Option<i32>,
    pub target_month: Option<i32>,
    pub target_week: Option<i32>,
    pub target_date: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckIn {
    pub id: String,
    pub goal_id: String,
    pub mood_status: Option<String>,
    pub note: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCheckInInput {
    pub goal_id: String,
    pub mood_status: Option<String>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardPosition {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub active_year: i32,
    pub display_name: String,
    pub background_template: String,
    pub template_colors: HashMap<String, String>,
    pub font_mode: String,
    #[serde(default)]
    pub card_positions: HashMap<String, CardPosition>,
}

impl Default for AppSettings {
    fn default() -> Self {
        let mut template_colors = HashMap::new();
        template_colors.insert("gingham".to_string(), "#a5d8ff".to_string());
        template_colors.insert("floral".to_string(), "#f7cad0".to_string());
        template_colors.insert("grid".to_string(), "#5c7c99".to_string());
        template_colors.insert("slate".to_string(), "#2b3036".to_string());
        template_colors.insert("wood".to_string(), "#6b4f3a".to_string());
        template_colors.insert("dots".to_string(), "#b7e4c7".to_string());
        template_colors.insert("lined".to_string(), "#ffd6ba".to_string());
        template_colors.insert("linen".to_string(), "#d8c7ff".to_string());

        Self {
            active_year: chrono::Local::now().year(),
            display_name: String::new(),
            background_template: "gingham".to_string(),
            template_colors,
            font_mode: "handwriting".to_string(),
            card_positions: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeriodReflection {
    pub id: String,
    pub year: i32,
    pub month: i32,
    pub week: Option<i32>,
    pub mood_status: Option<String>,
    pub note: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavePeriodReflectionInput {
    pub year: i32,
    pub month: i32,
    pub week: Option<i32>,
    pub mood_status: Option<String>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JournalBackup {
    pub backup_version: i32,
    pub exported_at: String,
    pub settings: AppSettings,
    pub categories: Vec<Category>,
    pub goals: Vec<Goal>,
    pub check_ins: Vec<CheckIn>,
    pub period_reflections: Vec<PeriodReflection>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DbStatus {
    pub ready: bool,
    pub db_path: String,
    pub schema_version: i32,
    pub category_count: i64,
    pub goal_count: i64,
}
