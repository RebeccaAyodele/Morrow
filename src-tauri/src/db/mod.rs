pub mod migrations;

use crate::models::{
    AppSettings, Category, CheckIn, CreateCategoryInput, CreateCheckInInput, CreateGoalInput,
    DbStatus, Goal, GoalFilter, JournalBackup, PeriodReflection, RescheduleGoalInput,
    SavePeriodReflectionInput, UpdateCategoryInput, UpdateGoalInput,
};
use chrono::Utc;
use rusqlite::{Connection, OptionalExtension, Row, params};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use uuid::Uuid;

const SETTINGS_KEY: &str = "app_settings";
const AI_CONFIG_KEY: &str = "ai_config";
const REMINDER_SETTINGS_KEY: &str = "reminder_settings";
const UPDATE_SETTINGS_KEY: &str = "update_settings";
const VALID_LEVELS: [&str; 4] = ["yearly", "monthly", "weekly", "daily"];
const VALID_STATUSES: [&str; 4] = ["active", "completed", "rescheduled", "abandoned"];

pub struct Database {
    conn: Mutex<Connection>,
    db_path: PathBuf,
    schema_version: i32,
}

impl Database {
    pub fn open(path: PathBuf) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create database directory: {e}"))?;
        }

        let mut conn = Connection::open(&path)
            .map_err(|e| format!("Failed to open SQLite database at {}: {e}", path.display()))?;

        Self::configure_connection(&conn, true)?;
        let schema_version = migrations::run_migrations(&mut conn)?;

        Ok(Self {
            conn: Mutex::new(conn),
            db_path: path,
            schema_version,
        })
    }

    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, String> {
        let mut conn = Connection::open_in_memory()
            .map_err(|e| format!("Failed to open in-memory SQLite database: {e}"))?;
        Self::configure_connection(&conn, false)?;
        let schema_version = migrations::run_migrations(&mut conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
            db_path: PathBuf::from(":memory:"),
            schema_version,
        })
    }

    fn configure_connection(conn: &Connection, enable_wal: bool) -> Result<(), String> {
        conn.pragma_update(None, "foreign_keys", "ON")
            .map_err(|e| format!("Failed to enable foreign_keys PRAGMA: {e}"))?;
        conn.pragma_update(None, "busy_timeout", 5000)
            .map_err(|e| format!("Failed to set busy_timeout PRAGMA: {e}"))?;
        if enable_wal {
            let _: String = conn
                .pragma_query_value(None, "journal_mode", |row| row.get(0))
                .or_else(|_| Ok(String::new()))
                .map_err(|e: rusqlite::Error| format!("Failed to query journal_mode: {e}"))?;
            conn.execute_batch("PRAGMA journal_mode = WAL;")
                .map_err(|e| format!("Failed to enable WAL mode: {e}"))?;
        }
        Ok(())
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Connection>, String> {
        self.conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())
    }

    pub fn get_status(&self) -> Result<DbStatus, String> {
        let conn = self.lock()?;
        let category_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM categories", [], |row| row.get(0))
            .map_err(|e| format!("Failed to count categories: {e}"))?;
        let goal_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM goals", [], |row| row.get(0))
            .map_err(|e| format!("Failed to count goals: {e}"))?;

        Ok(DbStatus {
            ready: true,
            db_path: self.db_path.display().to_string(),
            schema_version: self.schema_version,
            category_count,
            goal_count,
        })
    }

    // -------------------------------------------------------------------------
    // Categories
    // -------------------------------------------------------------------------

    pub fn list_categories(&self, year: i32, include_archived: bool) -> Result<Vec<Category>, String> {
        let conn = self.lock()?;
        let sql = if include_archived {
            "SELECT id, year, name, description, sort_order, paper_style, archived_at, created_at, updated_at
             FROM categories
             WHERE year = ?1
             ORDER BY sort_order ASC, created_at ASC"
        } else {
            "SELECT id, year, name, description, sort_order, paper_style, archived_at, created_at, updated_at
             FROM categories
             WHERE year = ?1 AND archived_at IS NULL
             ORDER BY sort_order ASC, created_at ASC"
        };

        let mut stmt = conn
            .prepare(sql)
            .map_err(|e| format!("Failed to prepare list_categories query: {e}"))?;
        let rows = stmt
            .query_map(params![year], Self::map_category)
            .map_err(|e| format!("Failed to query categories: {e}"))?;

        let mut result = Vec::new();
        for row in rows {
            result.push(row.map_err(|e| format!("Failed to decode category row: {e}"))?);
        }
        Ok(result)
    }

    pub fn create_category(&self, input: CreateCategoryInput) -> Result<Category, String> {
        let trimmed = input.name.trim();
        if trimmed.is_empty() {
            return Err("Category name cannot be empty".to_string());
        }

        let conn = self.lock()?;
        let next_order: i32 = conn
            .query_row(
                "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM categories WHERE year = ?1",
                params![input.year],
                |row| row.get(0),
            )
            .map_err(|e| format!("Failed to compute category sort order: {e}"))?;

        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();
        let description = input
            .description
            .map(|d| d.trim().to_string())
            .filter(|d| !d.is_empty());

        conn.execute(
            "INSERT INTO categories (id, year, name, description, sort_order, paper_style, archived_at, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7, ?8)",
            params![
                &id,
                input.year,
                trimmed,
                &description,
                next_order,
                &input.paper_style,
                &now,
                &now
            ],
        )
        .map_err(|e| format!("Failed to create category: {e}"))?;

        Ok(Category {
            id,
            year: input.year,
            name: trimmed.to_string(),
            description,
            sort_order: next_order,
            paper_style: input.paper_style,
            archived_at: None,
            created_at: now.clone(),
            updated_at: now,
        })
    }

    pub fn update_category(&self, input: UpdateCategoryInput) -> Result<Category, String> {
        let conn = self.lock()?;
        let mut existing = Self::get_category_by_id(&conn, &input.id)?
            .ok_or_else(|| format!("Category not found: {}", input.id))?;

        if let Some(name) = input.name {
            let trimmed = name.trim();
            if trimmed.is_empty() {
                return Err("Category name cannot be empty".to_string());
            }
            existing.name = trimmed.to_string();
        }
        if let Some(desc) = input.description {
            let trimmed = desc.trim().to_string();
            existing.description = if trimmed.is_empty() { None } else { Some(trimmed) };
        }
        if let Some(style) = input.paper_style {
            existing.paper_style = if style.trim().is_empty() { None } else { Some(style) };
        }
        if let Some(archived) = input.archived {
            existing.archived_at = if archived {
                Some(Utc::now().to_rfc3339())
            } else {
                None
            };
        }
        existing.updated_at = Utc::now().to_rfc3339();

        conn.execute(
            "UPDATE categories
             SET name = ?1, description = ?2, paper_style = ?3, archived_at = ?4, updated_at = ?5
             WHERE id = ?6",
            params![
                &existing.name,
                &existing.description,
                &existing.paper_style,
                &existing.archived_at,
                &existing.updated_at,
                &existing.id
            ],
        )
        .map_err(|e| format!("Failed to update category: {e}"))?;

        Ok(existing)
    }

    pub fn reorder_categories(&self, ordered_ids: Vec<String>) -> Result<(), String> {
        let mut conn = self.lock()?;
        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed to start reorder transaction: {e}"))?;
        let now = Utc::now().to_rfc3339();
        for (idx, id) in ordered_ids.iter().enumerate() {
            tx.execute(
                "UPDATE categories SET sort_order = ?1, updated_at = ?2 WHERE id = ?3",
                params![idx as i32, &now, id],
            )
            .map_err(|e| format!("Failed to reorder category {id}: {e}"))?;
        }
        tx.commit()
            .map_err(|e| format!("Failed to commit reorder transaction: {e}"))?;
        Ok(())
    }

    pub fn delete_category(&self, id: &str) -> Result<(), String> {
        let mut conn = self.lock()?;
        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed to start delete_category transaction: {e}"))?;
        // Remove category-owned Yearly & Monthly goals while preserving unified Weekly & Daily items (their optional tag becomes NULL via ON DELETE SET NULL)
        tx.execute(
            "DELETE FROM goals WHERE category_id = ?1 AND level IN ('yearly', 'monthly')",
            params![id],
        )
        .map_err(|e| format!("Failed to delete category goals: {e}"))?;
        tx.execute("DELETE FROM categories WHERE id = ?1", params![id])
            .map_err(|e| format!("Failed to delete category: {e}"))?;
        tx.commit()
            .map_err(|e| format!("Failed to commit delete_category transaction: {e}"))?;
        Ok(())
    }

    fn get_category_by_id(conn: &Connection, id: &str) -> Result<Option<Category>, String> {
        conn.query_row(
            "SELECT id, year, name, description, sort_order, paper_style, archived_at, created_at, updated_at
             FROM categories WHERE id = ?1",
            params![id],
            Self::map_category,
        )
        .optional()
        .map_err(|e| format!("Failed to fetch category {id}: {e}"))
    }

    fn map_category(row: &Row<'_>) -> rusqlite::Result<Category> {
        Ok(Category {
            id: row.get(0)?,
            year: row.get(1)?,
            name: row.get(2)?,
            description: row.get(3)?,
            sort_order: row.get(4)?,
            paper_style: row.get(5)?,
            archived_at: row.get(6)?,
            created_at: row.get(7)?,
            updated_at: row.get(8)?,
        })
    }

    // -------------------------------------------------------------------------
    // Goals (Yearly -> Monthly -> Weekly -> Daily)
    // -------------------------------------------------------------------------

    pub fn list_goals(&self, filter: GoalFilter) -> Result<Vec<Goal>, String> {
        let conn = self.lock()?;
        let mut clauses: Vec<String> = Vec::new();
        let mut values: Vec<rusqlite::types::Value> = Vec::new();

        if let Some(category_id) = filter.category_id {
            clauses.push(format!("category_id = ?{}", values.len() + 1));
            values.push(category_id.into());
        }
        if let Some(parent_id) = filter.parent_id {
            clauses.push(format!("parent_id = ?{}", values.len() + 1));
            values.push(parent_id.into());
        }
        if let Some(level) = filter.level {
            clauses.push(format!("level = ?{}", values.len() + 1));
            values.push(level.into());
        }
        if let Some(target_year) = filter.target_year {
            clauses.push(format!("target_year = ?{}", values.len() + 1));
            values.push(target_year.into());
        }
        if let Some(target_month) = filter.target_month {
            clauses.push(format!("target_month = ?{}", values.len() + 1));
            values.push(target_month.into());
        }
        if let Some(target_week) = filter.target_week {
            clauses.push(format!("target_week = ?{}", values.len() + 1));
            values.push(target_week.into());
        }
        if let Some(target_date) = filter.target_date {
            clauses.push(format!("target_date = ?{}", values.len() + 1));
            values.push(target_date.into());
        }

        let where_sql = if clauses.is_empty() {
            String::new()
        } else {
            format!("WHERE {}", clauses.join(" AND "))
        };

        let sql = format!(
            "SELECT id, category_id, parent_id, level, title, notes, status,
                    target_year, target_month, target_week, target_date,
                    sort_order, completed_at, abandoned_at, created_at, updated_at
             FROM goals
             {where_sql}
             ORDER BY sort_order ASC, created_at ASC"
        );

        let mut stmt = conn
            .prepare(&sql)
            .map_err(|e| format!("Failed to prepare list_goals query: {e}"))?;
        let rows = stmt
            .query_map(rusqlite::params_from_iter(values.iter()), Self::map_goal)
            .map_err(|e| format!("Failed to query goals: {e}"))?;

        let mut result = Vec::new();
        for row in rows {
            result.push(row.map_err(|e| format!("Failed to decode goal row: {e}"))?);
        }
        Ok(result)
    }

    pub fn create_goal(&self, input: CreateGoalInput) -> Result<Goal, String> {
        if !VALID_LEVELS.contains(&input.level.as_str()) {
            return Err(format!("Invalid goal level: {}", input.level));
        }
        let trimmed = input.title.trim();
        if trimmed.is_empty() {
            return Err("Goal title cannot be empty".to_string());
        }

        let normalized_category = input
            .category_id
            .map(|c| c.trim().to_string())
            .filter(|c| !c.is_empty());

        if matches!(input.level.as_str(), "yearly" | "monthly") && normalized_category.is_none() {
            return Err(format!(
                "A category is required for {} goals",
                input.level
            ));
        }

        let conn = self.lock()?;
        let next_order: i32 = conn
            .query_row(
                "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM goals
                 WHERE COALESCE(category_id, '') = COALESCE(?1, '') AND level = ?2",
                params![&normalized_category, &input.level],
                |row| row.get(0),
            )
            .map_err(|e| format!("Failed to compute goal sort order: {e}"))?;

        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();
        let notes = input
            .notes
            .map(|n| n.trim().to_string())
            .filter(|n| !n.is_empty());

        conn.execute(
            "INSERT INTO goals (
                id, category_id, parent_id, level, title, notes, status,
                target_year, target_month, target_week, target_date,
                sort_order, completed_at, abandoned_at, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'active', ?7, ?8, ?9, ?10, ?11, NULL, NULL, ?12, ?13)",
            params![
                &id,
                &normalized_category,
                &input.parent_id,
                &input.level,
                trimmed,
                &notes,
                input.target_year,
                input.target_month,
                input.target_week,
                &input.target_date,
                next_order,
                &now,
                &now
            ],
        )
        .map_err(|e| format!("Failed to create goal: {e}"))?;

        Ok(Goal {
            id,
            category_id: normalized_category,
            parent_id: input.parent_id,
            level: input.level,
            title: trimmed.to_string(),
            notes,
            status: "active".to_string(),
            target_year: input.target_year,
            target_month: input.target_month,
            target_week: input.target_week,
            target_date: input.target_date,
            sort_order: next_order,
            completed_at: None,
            abandoned_at: None,
            created_at: now.clone(),
            updated_at: now,
        })
    }

    pub fn update_goal(&self, input: UpdateGoalInput) -> Result<Goal, String> {
        let conn = self.lock()?;
        let mut existing = Self::get_goal_by_id(&conn, &input.id)?
            .ok_or_else(|| format!("Goal not found: {}", input.id))?;

        if let Some(title) = input.title {
            let trimmed = title.trim();
            if trimmed.is_empty() {
                return Err("Goal title cannot be empty".to_string());
            }
            existing.title = trimmed.to_string();
        }
        if let Some(notes) = input.notes {
            let trimmed = notes.trim().to_string();
            existing.notes = if trimmed.is_empty() { None } else { Some(trimmed) };
        }
        if let Some(category_id) = input.category_id {
            let trimmed = category_id.trim().to_string();
            if trimmed.is_empty() {
                if matches!(existing.level.as_str(), "yearly" | "monthly") {
                    return Err("Yearly and monthly goals must stay in a category".to_string());
                }
                existing.category_id = None;
            } else {
                existing.category_id = Some(trimmed);
            }
        }
        if let Some(parent_id) = input.parent_id {
            existing.parent_id = if parent_id.trim().is_empty() {
                None
            } else {
                Some(parent_id)
            };
        }
        existing.updated_at = Utc::now().to_rfc3339();

        conn.execute(
            "UPDATE goals SET title = ?1, notes = ?2, category_id = ?3, parent_id = ?4, updated_at = ?5 WHERE id = ?6",
            params![
                &existing.title,
                &existing.notes,
                &existing.category_id,
                &existing.parent_id,
                &existing.updated_at,
                &existing.id
            ],
        )
        .map_err(|e| format!("Failed to update goal: {e}"))?;

        Ok(existing)
    }

    pub fn set_goal_status(&self, id: &str, status: &str) -> Result<Goal, String> {
        if !VALID_STATUSES.contains(&status) {
            return Err(format!("Invalid goal status: {status}"));
        }

        let conn = self.lock()?;
        let mut existing = Self::get_goal_by_id(&conn, id)?
            .ok_or_else(|| format!("Goal not found: {id}"))?;

        let now = Utc::now().to_rfc3339();
        existing.status = status.to_string();
        existing.completed_at = if status == "completed" {
            Some(now.clone())
        } else {
            None
        };
        existing.abandoned_at = if status == "abandoned" {
            Some(now.clone())
        } else {
            None
        };
        existing.updated_at = now;

        conn.execute(
            "UPDATE goals SET status = ?1, completed_at = ?2, abandoned_at = ?3, updated_at = ?4 WHERE id = ?5",
            params![
                &existing.status,
                &existing.completed_at,
                &existing.abandoned_at,
                &existing.updated_at,
                &existing.id
            ],
        )
        .map_err(|e| format!("Failed to update goal status: {e}"))?;

        Ok(existing)
    }

    pub fn reschedule_goal(&self, input: RescheduleGoalInput) -> Result<Goal, String> {
        let conn = self.lock()?;
        let mut existing = Self::get_goal_by_id(&conn, &input.id)?
            .ok_or_else(|| format!("Goal not found: {}", input.id))?;

        if input.target_year.is_some() {
            existing.target_year = input.target_year;
        }
        if input.target_month.is_some() {
            existing.target_month = input.target_month;
        }
        if input.target_week.is_some() {
            existing.target_week = input.target_week;
        }
        if input.target_date.is_some() {
            existing.target_date = input.target_date;
        }
        existing.updated_at = Utc::now().to_rfc3339();

        conn.execute(
            "UPDATE goals
             SET target_year = ?1, target_month = ?2, target_week = ?3, target_date = ?4, updated_at = ?5
             WHERE id = ?6",
            params![
                existing.target_year,
                existing.target_month,
                existing.target_week,
                &existing.target_date,
                &existing.updated_at,
                &existing.id
            ],
        )
        .map_err(|e| format!("Failed to reschedule goal: {e}"))?;

        Ok(existing)
    }

    pub fn delete_goal(&self, id: &str) -> Result<(), String> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM goals WHERE id = ?1", params![id])
            .map_err(|e| format!("Failed to delete goal: {e}"))?;
        Ok(())
    }

    fn get_goal_by_id(conn: &Connection, id: &str) -> Result<Option<Goal>, String> {
        conn.query_row(
            "SELECT id, category_id, parent_id, level, title, notes, status,
                    target_year, target_month, target_week, target_date,
                    sort_order, completed_at, abandoned_at, created_at, updated_at
             FROM goals WHERE id = ?1",
            params![id],
            Self::map_goal,
        )
        .optional()
        .map_err(|e| format!("Failed to fetch goal {id}: {e}"))
    }

    fn map_goal(row: &Row<'_>) -> rusqlite::Result<Goal> {
        Ok(Goal {
            id: row.get(0)?,
            category_id: row.get(1)?,
            parent_id: row.get(2)?,
            level: row.get(3)?,
            title: row.get(4)?,
            notes: row.get(5)?,
            status: row.get(6)?,
            target_year: row.get(7)?,
            target_month: row.get(8)?,
            target_week: row.get(9)?,
            target_date: row.get(10)?,
            sort_order: row.get(11)?,
            completed_at: row.get(12)?,
            abandoned_at: row.get(13)?,
            created_at: row.get(14)?,
            updated_at: row.get(15)?,
        })
    }

    // -------------------------------------------------------------------------
    // Check-ins
    // -------------------------------------------------------------------------

    pub fn list_check_ins(&self, goal_id: &str) -> Result<Vec<CheckIn>, String> {
        let conn = self.lock()?;
        let mut stmt = conn
            .prepare(
                "SELECT id, goal_id, mood_status, note, created_at
                 FROM check_ins
                 WHERE goal_id = ?1
                 ORDER BY created_at DESC",
            )
            .map_err(|e| format!("Failed to prepare list_check_ins query: {e}"))?;

        let rows = stmt
            .query_map(params![goal_id], |row| {
                Ok(CheckIn {
                    id: row.get(0)?,
                    goal_id: row.get(1)?,
                    mood_status: row.get(2)?,
                    note: row.get(3)?,
                    created_at: row.get(4)?,
                })
            })
            .map_err(|e| format!("Failed to query check-ins: {e}"))?;

        let mut result = Vec::new();
        for row in rows {
            result.push(row.map_err(|e| format!("Failed to decode check-in row: {e}"))?);
        }
        Ok(result)
    }

    pub fn create_check_in(&self, input: CreateCheckInInput) -> Result<CheckIn, String> {
        let trimmed = input.note.trim();
        if trimmed.is_empty() {
            return Err("Check-in note cannot be empty".to_string());
        }

        let conn = self.lock()?;
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();

        conn.execute(
            "INSERT INTO check_ins (id, goal_id, mood_status, note, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![&id, &input.goal_id, &input.mood_status, trimmed, &now],
        )
        .map_err(|e| format!("Failed to create check-in: {e}"))?;

        Ok(CheckIn {
            id,
            goal_id: input.goal_id,
            mood_status: input.mood_status,
            note: trimmed.to_string(),
            created_at: now,
        })
    }

    pub fn delete_check_in(&self, id: &str) -> Result<(), String> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM check_ins WHERE id = ?1", params![id])
            .map_err(|e| format!("Failed to delete check-in: {e}"))?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Weekly & Monthly Period Reflections (Wrapped Check-ins)
    // -------------------------------------------------------------------------

    pub fn get_period_reflection(
        &self,
        year: i32,
        month: i32,
        week: Option<i32>,
    ) -> Result<Option<PeriodReflection>, String> {
        let conn = self.lock()?;
        let row = match week {
            Some(w) => conn
                .query_row(
                    "SELECT id, year, month, week, mood_status, note, created_at, updated_at
                     FROM period_reflections
                     WHERE year = ?1 AND month = ?2 AND week = ?3
                     ORDER BY updated_at DESC LIMIT 1",
                    params![year, month, w],
                    Self::map_reflection,
                )
                .optional(),
            None => conn
                .query_row(
                    "SELECT id, year, month, week, mood_status, note, created_at, updated_at
                     FROM period_reflections
                     WHERE year = ?1 AND month = ?2 AND week IS NULL
                     ORDER BY updated_at DESC LIMIT 1",
                    params![year, month],
                    Self::map_reflection,
                )
                .optional(),
        };
        row.map_err(|e| format!("Failed to read period reflection: {e}"))
    }

    pub fn save_period_reflection(
        &self,
        input: SavePeriodReflectionInput,
    ) -> Result<PeriodReflection, String> {
        let existing = self.get_period_reflection(input.year, input.month, input.week)?;
        let conn = self.lock()?;
        let now = Utc::now().to_rfc3339();
        let trimmed = input.note.trim().to_string();

        if let Some(mut refl) = existing {
            refl.mood_status = input.mood_status;
            refl.note = trimmed;
            refl.updated_at = now;
            conn.execute(
                "UPDATE period_reflections
                 SET mood_status = ?1, note = ?2, updated_at = ?3
                 WHERE id = ?4",
                params![&refl.mood_status, &refl.note, &refl.updated_at, &refl.id],
            )
            .map_err(|e| format!("Failed to update period reflection: {e}"))?;
            Ok(refl)
        } else {
            let id = Uuid::new_v4().to_string();
            conn.execute(
                "INSERT INTO period_reflections (id, year, month, week, mood_status, note, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    &id,
                    input.year,
                    input.month,
                    input.week,
                    &input.mood_status,
                    &trimmed,
                    &now,
                    &now
                ],
            )
            .map_err(|e| format!("Failed to create period reflection: {e}"))?;

            Ok(PeriodReflection {
                id,
                year: input.year,
                month: input.month,
                week: input.week,
                mood_status: input.mood_status,
                note: trimmed,
                created_at: now.clone(),
                updated_at: now,
            })
        }
    }

    fn map_reflection(row: &Row<'_>) -> rusqlite::Result<PeriodReflection> {
        Ok(PeriodReflection {
            id: row.get(0)?,
            year: row.get(1)?,
            month: row.get(2)?,
            week: row.get(3)?,
            mood_status: row.get(4)?,
            note: row.get(5)?,
            created_at: row.get(6)?,
            updated_at: row.get(7)?,
        })
    }

    // -------------------------------------------------------------------------
    // App Settings (Background Template, Template Colors, Active Year, Profile)
    // -------------------------------------------------------------------------

    pub fn get_settings(&self) -> Result<AppSettings, String> {
        let conn = self.lock()?;
        let json: Option<String> = conn
            .query_row(
                "SELECT value_json FROM app_settings WHERE key = ?1",
                params![SETTINGS_KEY],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed to read settings: {e}"))?;

        match json {
            Some(raw) => serde_json::from_str::<AppSettings>(&raw)
                .map_err(|e| format!("Failed to deserialize settings: {e}")),
            None => Ok(AppSettings::default()),
        }
    }

    pub fn save_settings(&self, settings: AppSettings) -> Result<AppSettings, String> {
        let conn = self.lock()?;
        let json = serde_json::to_string(&settings)
            .map_err(|e| format!("Failed to serialize settings: {e}"))?;
        let now = Utc::now().to_rfc3339();

        conn.execute(
            "INSERT INTO app_settings (key, value_json, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![SETTINGS_KEY, &json, &now],
        )
        .map_err(|e| format!("Failed to save settings: {e}"))?;

        Ok(settings)
    }

    pub fn get_ai_config(&self) -> Result<crate::ai::AiConfig, String> {
        let conn = self.lock()?;
        let json: Option<String> = conn
            .query_row(
                "SELECT value_json FROM app_settings WHERE key = ?1",
                params![AI_CONFIG_KEY],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed to read AI config: {e}"))?;

        match json {
            Some(raw) => serde_json::from_str::<crate::ai::AiConfig>(&raw)
                .map_err(|e| format!("Failed to deserialize AI config: {e}")),
            None => Ok(crate::ai::AiConfig::default()),
        }
    }

    pub fn save_ai_config(&self, config: crate::ai::AiConfig) -> Result<crate::ai::AiConfig, String> {
        let conn = self.lock()?;
        let json = serde_json::to_string(&config)
            .map_err(|e| format!("Failed to serialize AI config: {e}"))?;
        let now = Utc::now().to_rfc3339();

        conn.execute(
            "INSERT INTO app_settings (key, value_json, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![AI_CONFIG_KEY, &json, &now],
        )
        .map_err(|e| format!("Failed to save AI config: {e}"))?;

        Ok(config)
    }

    // -------------------------------------------------------------------------
    // Local Reminder Settings & Update Settings
    // -------------------------------------------------------------------------

    pub fn count_pending_daily_tasks(&self, target_date: &str) -> Result<usize, String> {
        let conn = self.lock()?;
        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM goals
                 WHERE level = 'daily' AND target_date = ?1 AND status = 'active'",
                params![target_date],
                |row| row.get(0),
            )
            .map_err(|e| format!("Failed to count pending daily tasks: {e}"))?;
        Ok(count.max(0) as usize)
    }

    pub fn list_active_daily_task_titles(&self, target_date: &str) -> Result<Vec<String>, String> {
        let conn = self.lock()?;
        let mut stmt = conn
            .prepare(
                "SELECT title FROM goals
                 WHERE level = 'daily' AND target_date = ?1 AND status = 'active'
                 ORDER BY sort_order ASC, created_at ASC",
            )
            .map_err(|e| format!("Failed to prepare daily task query: {e}"))?;
        let rows = stmt
            .query_map(params![target_date], |row| row.get::<_, String>(0))
            .map_err(|e| format!("Failed to query daily tasks: {e}"))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| format!("Failed to read daily task title: {e}"))?);
        }
        Ok(out)
    }

    pub fn list_active_weekly_goal_titles(
        &self,
        year: i32,
        month: i32,
        week: i32,
    ) -> Result<Vec<String>, String> {
        let conn = self.lock()?;
        let mut stmt = conn
            .prepare(
                "SELECT title FROM goals
                 WHERE level = 'weekly' AND target_year = ?1 AND target_month = ?2 AND target_week = ?3 AND status = 'active'
                 ORDER BY sort_order ASC, created_at ASC",
            )
            .map_err(|e| format!("Failed to prepare weekly goal query: {e}"))?;
        let rows = stmt
            .query_map(params![year, month, week], |row| row.get::<_, String>(0))
            .map_err(|e| format!("Failed to query weekly goals: {e}"))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| format!("Failed to read weekly goal title: {e}"))?);
        }
        Ok(out)
    }

    pub fn list_active_monthly_objective_titles(
        &self,
        year: i32,
        month: i32,
    ) -> Result<Vec<String>, String> {
        let conn = self.lock()?;
        let mut stmt = conn
            .prepare(
                "SELECT title FROM goals
                 WHERE level = 'monthly' AND target_year = ?1 AND target_month = ?2 AND status = 'active'
                 ORDER BY sort_order ASC, created_at ASC",
            )
            .map_err(|e| format!("Failed to prepare monthly objective query: {e}"))?;
        let rows = stmt
            .query_map(params![year, month], |row| row.get::<_, String>(0))
            .map_err(|e| format!("Failed to query monthly objectives: {e}"))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| format!("Failed to read monthly objective title: {e}"))?);
        }
        Ok(out)
    }

    pub fn get_reminder_settings(&self) -> Result<crate::reminders::ReminderSettings, String> {
        let conn = self.lock()?;
        let json: Option<String> = conn
            .query_row(
                "SELECT value_json FROM app_settings WHERE key = ?1",
                params![REMINDER_SETTINGS_KEY],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed to read reminder settings: {e}"))?;

        match json {
            Some(raw) => serde_json::from_str(&raw)
                .map_err(|e| format!("Failed to deserialize reminder settings: {e}")),
            None => Ok(crate::reminders::ReminderSettings::default()),
        }
    }

    pub fn save_reminder_settings(
        &self,
        settings: crate::reminders::ReminderSettings,
    ) -> Result<crate::reminders::ReminderSettings, String> {
        let conn = self.lock()?;
        let json = serde_json::to_string(&settings)
            .map_err(|e| format!("Failed to serialize reminder settings: {e}"))?;
        let now = Utc::now().to_rfc3339();

        conn.execute(
            "INSERT INTO app_settings (key, value_json, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![REMINDER_SETTINGS_KEY, &json, &now],
        )
        .map_err(|e| format!("Failed to save reminder settings: {e}"))?;

        Ok(settings)
    }

    pub fn get_update_settings(&self) -> Result<crate::updates::UpdateSettings, String> {
        let conn = self.lock()?;
        let json: Option<String> = conn
            .query_row(
                "SELECT value_json FROM app_settings WHERE key = ?1",
                params![UPDATE_SETTINGS_KEY],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed to read update settings: {e}"))?;

        match json {
            Some(raw) => serde_json::from_str(&raw)
                .map_err(|e| format!("Failed to deserialize update settings: {e}")),
            None => Ok(crate::updates::UpdateSettings::default()),
        }
    }

    pub fn save_update_settings(
        &self,
        settings: crate::updates::UpdateSettings,
    ) -> Result<crate::updates::UpdateSettings, String> {
        let conn = self.lock()?;
        let json = serde_json::to_string(&settings)
            .map_err(|e| format!("Failed to serialize update settings: {e}"))?;
        let now = Utc::now().to_rfc3339();

        conn.execute(
            "INSERT INTO app_settings (key, value_json, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![UPDATE_SETTINGS_KEY, &json, &now],
        )
        .map_err(|e| format!("Failed to save update settings: {e}"))?;

        Ok(settings)
    }

    // -------------------------------------------------------------------------
    // Local Offline Backup Export & Safe Transactional Restore (No API keys)
    // -------------------------------------------------------------------------

    pub fn export_backup_json(&self) -> Result<String, String> {
        let backup = self.export_backup_struct()?;
        serde_json::to_string_pretty(&backup)
            .map_err(|e| format!("Failed to serialize backup JSON: {e}"))
    }

    pub fn export_backup_struct(&self) -> Result<JournalBackup, String> {
        let settings = self.get_settings()?;
        let conn = self.lock()?;

        let categories: Vec<Category> = {
            let mut stmt = conn
                .prepare(
                    "SELECT id, year, name, description, sort_order, paper_style, archived_at, created_at, updated_at
                     FROM categories ORDER BY year ASC, sort_order ASC, created_at ASC",
                )
                .map_err(|e| format!("Failed to prepare categories export: {e}"))?;
            let rows = stmt
                .query_map([], Self::map_category)
                .map_err(|e| format!("Failed to query categories export: {e}"))?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| format!("Failed to decode category export: {e}"))?
        };

        let goals: Vec<Goal> = {
            let mut stmt = conn
                .prepare(
                    "SELECT id, category_id, parent_id, level, title, notes, status,
                            target_year, target_month, target_week, target_date,
                            sort_order, completed_at, abandoned_at, created_at, updated_at
                     FROM goals ORDER BY created_at ASC",
                )
                .map_err(|e| format!("Failed to prepare goals export: {e}"))?;
            let rows = stmt
                .query_map([], Self::map_goal)
                .map_err(|e| format!("Failed to query goals export: {e}"))?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| format!("Failed to decode goal export: {e}"))?
        };

        let check_ins: Vec<CheckIn> = {
            let mut stmt = conn
                .prepare("SELECT id, goal_id, mood_status, note, created_at FROM check_ins ORDER BY created_at ASC")
                .map_err(|e| format!("Failed to prepare check_ins export: {e}"))?;
            let rows = stmt
                .query_map([], |row| {
                    Ok(CheckIn {
                        id: row.get(0)?,
                        goal_id: row.get(1)?,
                        mood_status: row.get(2)?,
                        note: row.get(3)?,
                        created_at: row.get(4)?,
                    })
                })
                .map_err(|e| format!("Failed to query check_ins export: {e}"))?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| format!("Failed to decode check_in export: {e}"))?
        };

        let period_reflections: Vec<PeriodReflection> = {
            let mut stmt = conn
                .prepare(
                    "SELECT id, year, month, week, mood_status, note, created_at, updated_at
                     FROM period_reflections ORDER BY year ASC, month ASC, week ASC",
                )
                .map_err(|e| format!("Failed to prepare reflections export: {e}"))?;
            let rows = stmt
                .query_map([], Self::map_reflection)
                .map_err(|e| format!("Failed to query reflections export: {e}"))?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| format!("Failed to decode reflection export: {e}"))?
        };

        Ok(JournalBackup {
            backup_version: 1,
            exported_at: Utc::now().to_rfc3339(),
            settings,
            categories,
            goals,
            check_ins,
            period_reflections,
        })
    }

    /// Conflict-safe two-way merge for encrypted Local Wi-Fi Sync.
    /// Keeps records from both devices and uses newest `updated_at` when both edited the same UUID.
    pub fn merge_sync_bundle(
        &self,
        incoming: &JournalBackup,
    ) -> Result<crate::sync::SyncMergeStats, String> {
        if incoming.backup_version != 1 {
            return Err(format!(
                "Unsupported sync format version: {}",
                incoming.backup_version
            ));
        }

        let mut stats = crate::sync::SyncMergeStats::default();
        let mut conn = self.lock()?;
        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed to start sync merge transaction: {e}"))?;

        // 1. Merge Categories (newest updated_at wins)
        for cat in &incoming.categories {
            let existing_updated: Option<String> = tx
                .query_row(
                    "SELECT updated_at FROM categories WHERE id = ?1",
                    params![&cat.id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|e| format!("Failed to check category during sync: {e}"))?;

            match existing_updated {
                None => {
                    tx.execute(
                        "INSERT INTO categories (id, year, name, description, sort_order, paper_style, archived_at, created_at, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                        params![
                            &cat.id,
                            cat.year,
                            &cat.name,
                            &cat.description,
                            cat.sort_order,
                            &cat.paper_style,
                            &cat.archived_at,
                            &cat.created_at,
                            &cat.updated_at
                        ],
                    )
                    .map_err(|e| format!("Failed to insert synced category: {e}"))?;
                    stats.categories_added += 1;
                }
                Some(existing_ts) if cat.updated_at > existing_ts => {
                    tx.execute(
                        "UPDATE categories
                         SET year = ?1, name = ?2, description = ?3, sort_order = ?4,
                             paper_style = ?5, archived_at = ?6, updated_at = ?7
                         WHERE id = ?8",
                        params![
                            cat.year,
                            &cat.name,
                            &cat.description,
                            cat.sort_order,
                            &cat.paper_style,
                            &cat.archived_at,
                            &cat.updated_at,
                            &cat.id
                        ],
                    )
                    .map_err(|e| format!("Failed to update synced category: {e}"))?;
                    stats.categories_updated += 1;
                }
                _ => {}
            }
        }

        // 2. Merge Goals in strict topological hierarchy order (yearly -> monthly -> weekly -> daily)
        for level in ["yearly", "monthly", "weekly", "daily"] {
            let ordered_goals = incoming
                .goals
                .iter()
                .filter(|g| g.level == level && g.parent_id.is_none())
                .chain(
                    incoming
                        .goals
                        .iter()
                        .filter(|g| g.level == level && g.parent_id.is_some()),
                );

            for goal in ordered_goals {
                // Verify optional FKs exist so foreign_keys = ON never fails
                let safe_cat_id = match &goal.category_id {
                    Some(cid) => {
                        let exists: bool = tx
                            .query_row(
                                "SELECT EXISTS(SELECT 1 FROM categories WHERE id = ?1)",
                                params![cid],
                                |row| row.get(0),
                            )
                            .unwrap_or(false);
                        if exists { Some(cid.clone()) } else { None }
                    }
                    None => None,
                };
                let safe_parent_id = match &goal.parent_id {
                    Some(pid) => {
                        let exists: bool = tx
                            .query_row(
                                "SELECT EXISTS(SELECT 1 FROM goals WHERE id = ?1)",
                                params![pid],
                                |row| row.get(0),
                            )
                            .unwrap_or(false);
                        if exists { Some(pid.clone()) } else { None }
                    }
                    None => None,
                };

                let existing_updated: Option<String> = tx
                    .query_row(
                        "SELECT updated_at FROM goals WHERE id = ?1",
                        params![&goal.id],
                        |row| row.get(0),
                    )
                    .optional()
                    .map_err(|e| format!("Failed to check goal during sync: {e}"))?;

                match existing_updated {
                    None => {
                        tx.execute(
                            "INSERT INTO goals (
                                id, category_id, parent_id, level, title, notes, status,
                                target_year, target_month, target_week, target_date,
                                sort_order, completed_at, abandoned_at, created_at, updated_at
                             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
                            params![
                                &goal.id,
                                &safe_cat_id,
                                &safe_parent_id,
                                &goal.level,
                                &goal.title,
                                &goal.notes,
                                &goal.status,
                                goal.target_year,
                                goal.target_month,
                                goal.target_week,
                                &goal.target_date,
                                goal.sort_order,
                                &goal.completed_at,
                                &goal.abandoned_at,
                                &goal.created_at,
                                &goal.updated_at
                            ],
                        )
                        .map_err(|e| format!("Failed to insert synced goal: {e}"))?;
                        stats.goals_added += 1;
                    }
                    Some(existing_ts) if goal.updated_at > existing_ts => {
                        tx.execute(
                            "UPDATE goals
                             SET category_id = ?1, parent_id = ?2, level = ?3, title = ?4, notes = ?5,
                                 status = ?6, target_year = ?7, target_month = ?8, target_week = ?9,
                                 target_date = ?10, sort_order = ?11, completed_at = ?12,
                                 abandoned_at = ?13, updated_at = ?14
                             WHERE id = ?15",
                            params![
                                &safe_cat_id,
                                &safe_parent_id,
                                &goal.level,
                                &goal.title,
                                &goal.notes,
                                &goal.status,
                                goal.target_year,
                                goal.target_month,
                                goal.target_week,
                                &goal.target_date,
                                goal.sort_order,
                                &goal.completed_at,
                                &goal.abandoned_at,
                                &goal.updated_at,
                                &goal.id
                            ],
                        )
                        .map_err(|e| format!("Failed to update synced goal: {e}"))?;
                        stats.goals_updated += 1;
                    }
                    _ => {}
                }
            }
        }

        // 3. Merge Check-ins (insert if new and parent goal exists)
        for ci in &incoming.check_ins {
            let goal_exists: bool = tx
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM goals WHERE id = ?1)",
                    params![&ci.goal_id],
                    |row| row.get(0),
                )
                .unwrap_or(false);
            if !goal_exists {
                continue;
            }
            tx.execute(
                "INSERT OR IGNORE INTO check_ins (id, goal_id, mood_status, note, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![&ci.id, &ci.goal_id, &ci.mood_status, &ci.note, &ci.created_at],
            )
            .map_err(|e| format!("Failed to merge synced check-in: {e}"))?;
        }

        // 4. Merge Period Reflections (by period slot or UUID, newest updated_at wins)
        for refl in &incoming.period_reflections {
            let existing: Option<(String, String)> = match refl.week {
                Some(w) => tx
                    .query_row(
                        "SELECT id, updated_at FROM period_reflections WHERE year = ?1 AND month = ?2 AND week = ?3 LIMIT 1",
                        params![refl.year, refl.month, w],
                        |row| Ok((row.get(0)?, row.get(1)?)),
                    )
                    .optional()
                    .map_err(|e| format!("Failed to check reflection during sync: {e}"))?,
                None => tx
                    .query_row(
                        "SELECT id, updated_at FROM period_reflections WHERE year = ?1 AND month = ?2 AND week IS NULL LIMIT 1",
                        params![refl.year, refl.month],
                        |row| Ok((row.get(0)?, row.get(1)?)),
                    )
                    .optional()
                    .map_err(|e| format!("Failed to check reflection during sync: {e}"))?,
            };

            match existing {
                None => {
                    tx.execute(
                        "INSERT INTO period_reflections (id, year, month, week, mood_status, note, created_at, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                        params![
                            &refl.id,
                            refl.year,
                            refl.month,
                            refl.week,
                            &refl.mood_status,
                            &refl.note,
                            &refl.created_at,
                            &refl.updated_at
                        ],
                    )
                    .map_err(|e| format!("Failed to insert synced reflection: {e}"))?;
                    stats.reflections_merged += 1;
                }
                Some((existing_id, existing_ts)) if refl.updated_at > existing_ts => {
                    tx.execute(
                        "UPDATE period_reflections
                         SET mood_status = ?1, note = ?2, updated_at = ?3
                         WHERE id = ?4",
                        params![&refl.mood_status, &refl.note, &refl.updated_at, &existing_id],
                    )
                    .map_err(|e| format!("Failed to update synced reflection: {e}"))?;
                    stats.reflections_merged += 1;
                }
                _ => {}
            }
        }

        tx.commit()
            .map_err(|e| format!("Failed to commit sync merge transaction: {e}"))?;

        Ok(stats)
    }

    pub fn import_backup_json(&self, raw_json: &str) -> Result<DbStatus, String> {
        let backup: JournalBackup = serde_json::from_str(raw_json)
            .map_err(|e| format!("Invalid Morrow backup file: {e}"))?;

        if backup.backup_version != 1 {
            return Err(format!(
                "Unsupported backup version: {}",
                backup.backup_version
            ));
        }

        let settings_json = serde_json::to_string(&backup.settings)
            .map_err(|e| format!("Failed to serialize settings from backup: {e}"))?;
        let now = Utc::now().to_rfc3339();

        {
            let mut conn = self.lock()?;
            let tx = conn
                .transaction()
                .map_err(|e| format!("Failed to start restore transaction: {e}"))?;

            // Clear user journal tables atomically inside the transaction
            tx.execute("DELETE FROM check_ins", [])
                .map_err(|e| format!("Failed to clear check_ins: {e}"))?;
            tx.execute("DELETE FROM goals", [])
                .map_err(|e| format!("Failed to clear goals: {e}"))?;
            tx.execute("DELETE FROM categories", [])
                .map_err(|e| format!("Failed to clear categories: {e}"))?;
            tx.execute("DELETE FROM period_reflections", [])
                .map_err(|e| format!("Failed to clear period_reflections: {e}"))?;

            for cat in &backup.categories {
                tx.execute(
                    "INSERT INTO categories (id, year, name, description, sort_order, paper_style, archived_at, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                    params![
                        &cat.id,
                        cat.year,
                        &cat.name,
                        &cat.description,
                        cat.sort_order,
                        &cat.paper_style,
                        &cat.archived_at,
                        &cat.created_at,
                        &cat.updated_at
                    ],
                )
                .map_err(|e| format!("Failed to restore category {}: {e}", cat.name))?;
            }

            // Insert goals in strict hierarchy order (yearly -> monthly -> weekly -> daily)
            // and roots before children within each level so foreign keys always succeed.
            for level in ["yearly", "monthly", "weekly", "daily"] {
                for goal in backup
                    .goals
                    .iter()
                    .filter(|g| g.level == level && g.parent_id.is_none())
                {
                    Self::insert_backup_goal(&tx, goal)?;
                }
                for goal in backup
                    .goals
                    .iter()
                    .filter(|g| g.level == level && g.parent_id.is_some())
                {
                    Self::insert_backup_goal(&tx, goal)?;
                }
            }

            for ci in &backup.check_ins {
                tx.execute(
                    "INSERT INTO check_ins (id, goal_id, mood_status, note, created_at)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![&ci.id, &ci.goal_id, &ci.mood_status, &ci.note, &ci.created_at],
                )
                .map_err(|e| format!("Failed to restore check-in: {e}"))?;
            }

            for refl in &backup.period_reflections {
                tx.execute(
                    "INSERT INTO period_reflections (id, year, month, week, mood_status, note, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![
                        &refl.id,
                        refl.year,
                        refl.month,
                        refl.week,
                        &refl.mood_status,
                        &refl.note,
                        &refl.created_at,
                        &refl.updated_at
                    ],
                )
                .map_err(|e| format!("Failed to restore reflection: {e}"))?;
            }

            tx.execute(
                "INSERT INTO app_settings (key, value_json, updated_at)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
                params![SETTINGS_KEY, &settings_json, &now],
            )
            .map_err(|e| format!("Failed to restore settings: {e}"))?;

            tx.commit()
                .map_err(|e| format!("Failed to commit restore transaction: {e}"))?;
        }

        self.get_status()
    }

    fn insert_backup_goal(tx: &rusqlite::Transaction<'_>, goal: &Goal) -> Result<(), String> {
        tx.execute(
            "INSERT INTO goals (
                id, category_id, parent_id, level, title, notes, status,
                target_year, target_month, target_week, target_date,
                sort_order, completed_at, abandoned_at, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
            params![
                &goal.id,
                &goal.category_id,
                &goal.parent_id,
                &goal.level,
                &goal.title,
                &goal.notes,
                &goal.status,
                goal.target_year,
                goal.target_month,
                goal.target_week,
                &goal.target_date,
                goal.sort_order,
                &goal.completed_at,
                &goal.abandoned_at,
                &goal.created_at,
                &goal.updated_at
            ],
        )
        .map_err(|e| format!("Failed to restore goal {}: {e}", goal.title))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_hierarchy_and_persists_settings() {
        let db = Database::open_in_memory().expect("in-memory db should open");

        // 1. Default settings & status
        let status = db.get_status().expect("status should work");
        assert!(status.ready);
        assert_eq!(status.schema_version, migrations::LATEST_SCHEMA_VERSION);

        let mut settings = db.get_settings().expect("default settings should load");
        assert_eq!(settings.background_template, "gingham");
        settings.background_template = "dots".to_string();
        settings
            .template_colors
            .insert("dots".to_string(), "#ffd6ba".to_string());
        db.save_settings(settings).expect("settings should save");
        let reloaded = db.get_settings().expect("saved settings should load");
        assert_eq!(reloaded.background_template, "dots");
        assert_eq!(
            reloaded.template_colors.get("dots").map(String::as_str),
            Some("#ffd6ba")
        );

        // 2. Category scoped to active year
        let cat = db
            .create_category(CreateCategoryInput {
                year: 2026,
                name: "Intellectual".to_string(),
                description: Some("Reading and learning goals".to_string()),
                paper_style: None,
            })
            .expect("category should create");

        let cats_2026 = db.list_categories(2026, false).expect("list 2026");
        assert_eq!(cats_2026.len(), 1);
        assert_eq!(db.list_categories(2025, false).expect("list 2025").len(), 0);

        // 3. Yearly -> Monthly -> Weekly -> Daily hierarchy
        let yearly = db
            .create_goal(CreateGoalInput {
                category_id: Some(cat.id.clone()),
                parent_id: None,
                level: "yearly".to_string(),
                title: "Read 24 books".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: None,
                target_week: None,
                target_date: None,
            })
            .expect("yearly resolution should create");

        let monthly = db
            .create_goal(CreateGoalInput {
                category_id: Some(cat.id.clone()),
                parent_id: Some(yearly.id.clone()),
                level: "monthly".to_string(),
                title: "Finish 2 books in January".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: Some(1),
                target_week: None,
                target_date: None,
            })
            .expect("monthly objective should create");

        let weekly = db
            .create_goal(CreateGoalInput {
                category_id: Some(cat.id.clone()),
                parent_id: Some(monthly.id.clone()),
                level: "weekly".to_string(),
                title: "Read 150 pages".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: Some(1),
                target_week: Some(2),
                target_date: None,
            })
            .expect("weekly goal should create");

        let daily = db
            .create_goal(CreateGoalInput {
                category_id: Some(cat.id.clone()),
                parent_id: Some(weekly.id.clone()),
                level: "daily".to_string(),
                title: "Read 25 pages before bed".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: Some(1),
                target_week: Some(2),
                target_date: Some("2026-01-08".to_string()),
            })
            .expect("daily task should create");

        // 4. Complete & abandon transitions
        let completed = db
            .set_goal_status(&daily.id, "completed")
            .expect("daily task should complete");
        assert_eq!(completed.status, "completed");
        assert!(completed.completed_at.is_some());

        let abandoned = db
            .set_goal_status(&weekly.id, "abandoned")
            .expect("weekly goal should abandon");
        assert_eq!(abandoned.status, "abandoned");
        assert!(abandoned.abandoned_at.is_some());

        // 5. Reschedule
        let moved = db
            .reschedule_goal(RescheduleGoalInput {
                id: daily.id.clone(),
                target_year: Some(2026),
                target_month: Some(1),
                target_week: Some(3),
                target_date: Some("2026-01-15".to_string()),
            })
            .expect("daily task should reschedule");
        assert_eq!(moved.target_week, Some(3));
        assert_eq!(moved.target_date.as_deref(), Some("2026-01-15"));

        // 6. Check-ins & Weekly/Monthly Period Reflections
        let checkin = db
            .create_check_in(CreateCheckInInput {
                goal_id: monthly.id.clone(),
                mood_status: Some("on_track".to_string()),
                note: "Enjoying the evening reading routine".to_string(),
            })
            .expect("check-in should create");
        assert_eq!(db.list_check_ins(&monthly.id).expect("list check-ins").len(), 1);
        db.delete_check_in(&checkin.id).expect("delete check-in");

        let refl = db
            .save_period_reflection(SavePeriodReflectionInput {
                year: 2026,
                month: 1,
                week: Some(2),
                mood_status: Some("steady".to_string()),
                note: "Calm and consistent week.".to_string(),
            })
            .expect("period reflection should save");
        let loaded_refl = db
            .get_period_reflection(2026, 1, Some(2))
            .expect("period reflection should load")
            .expect("period reflection should exist");
        assert_eq!(loaded_refl.id, refl.id);
        assert_eq!(loaded_refl.note, "Calm and consistent week.");

        // 7. Deleting a category removes its Yearly & Monthly goals while preserving unified Weekly & Daily tasks (with category_id cleared)
        db.delete_category(&cat.id).expect("category should delete");
        let remaining = db
            .list_goals(GoalFilter::default())
            .expect("list remaining goals");
        assert_eq!(remaining.len(), 2);
        assert!(remaining.iter().all(|g| g.category_id.is_none()));
        assert!(remaining.iter().all(|g| matches!(g.level.as_str(), "weekly" | "daily")));
    }

    #[test]
    fn reorders_archives_and_roundtrips_json_backup() {
        let db = Database::open_in_memory().expect("in-memory db should open");

        let c1 = db
            .create_category(CreateCategoryInput {
                year: 2026,
                name: "Finance".to_string(),
                description: None,
                paper_style: Some("sage".to_string()),
            })
            .expect("create c1");
        let c2 = db
            .create_category(CreateCategoryInput {
                year: 2026,
                name: "Career".to_string(),
                description: None,
                paper_style: Some("peach".to_string()),
            })
            .expect("create c2");

        // Reorder Career ahead of Finance
        db.reorder_categories(vec![c2.id.clone(), c1.id.clone()])
            .expect("reorder should succeed");
        let ordered = db.list_categories(2026, false).expect("list ordered");
        assert_eq!(ordered[0].name, "Career");
        assert_eq!(ordered[1].name, "Finance");

        // Add goal and period reflection
        db.create_goal(CreateGoalInput {
            category_id: Some(c1.id.clone()),
            parent_id: None,
            level: "monthly".to_string(),
            title: "Build emergency fund".to_string(),
            notes: None,
            target_year: Some(2026),
            target_month: Some(3),
            target_week: None,
            target_date: None,
        })
        .expect("create goal");

        db.save_period_reflection(SavePeriodReflectionInput {
            year: 2026,
            month: 3,
            week: None,
            mood_status: Some("growing".to_string()),
            note: "Proud of steady saving!".to_string(),
        })
        .expect("save reflection");

        // Export JSON backup
        let exported = db.export_backup_json().expect("export backup");

        // Invalid JSON must fail without touching data
        assert!(db.import_backup_json("{ not valid json").is_err());

        // Restore into a brand-new database
        let db2 = Database::open_in_memory().expect("second in-memory db");
        let restored_status = db2
            .import_backup_json(&exported)
            .expect("restore backup should succeed");
        assert_eq!(restored_status.category_count, 2);
        assert_eq!(restored_status.goal_count, 1);

        let restored_cats = db2.list_categories(2026, false).expect("list restored");
        assert_eq!(restored_cats[0].name, "Career");
        let restored_refl = db2
            .get_period_reflection(2026, 3, None)
            .expect("load restored reflection")
            .expect("reflection should exist");
        assert_eq!(restored_refl.note, "Proud of steady saving!");
    }

    #[test]
    fn migrations_are_idempotent() {
        let mut conn = Connection::open_in_memory().expect("in-memory conn");
        let v1 = migrations::run_migrations(&mut conn).expect("first migration run");
        let v2 = migrations::run_migrations(&mut conn).expect("second migration run");
        assert_eq!(v1, migrations::LATEST_SCHEMA_VERSION);
        assert_eq!(v2, migrations::LATEST_SCHEMA_VERSION);
    }

    #[test]
    fn rejects_empty_inputs_and_invalid_enums() {
        let db = Database::open_in_memory().expect("in-memory db");

        assert!(db
            .create_category(CreateCategoryInput {
                year: 2026,
                name: "   ".to_string(),
                description: None,
                paper_style: None,
            })
            .is_err());

        let cat = db
            .create_category(CreateCategoryInput {
                year: 2026,
                name: "Health".to_string(),
                description: None,
                paper_style: None,
            })
            .expect("create valid category");

        assert!(db
            .create_goal(CreateGoalInput {
                category_id: Some(cat.id.clone()),
                parent_id: None,
                level: "daily".to_string(),
                title: "   ".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: Some(1),
                target_week: Some(1),
                target_date: Some("2026-01-01".to_string()),
            })
            .is_err());

        assert!(db
            .create_goal(CreateGoalInput {
                category_id: Some(cat.id.clone()),
                parent_id: None,
                level: "century".to_string(),
                title: "Invalid level".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: None,
                target_week: None,
                target_date: None,
            })
            .is_err());

        // Yearly & Monthly goals require a category
        assert!(db
            .create_goal(CreateGoalInput {
                category_id: None,
                parent_id: None,
                level: "yearly".to_string(),
                title: "No category yearly".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: None,
                target_week: None,
                target_date: None,
            })
            .is_err());

        // Weekly & Daily goals work cleanly without a category, and can be tagged/untagged anytime
        let untagged_daily = db
            .create_goal(CreateGoalInput {
                category_id: None,
                parent_id: None,
                level: "daily".to_string(),
                title: "Buy groceries".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: Some(12),
                target_week: Some(4),
                target_date: Some("2026-12-25".to_string()),
            })
            .expect("untagged daily task should succeed");
        assert!(untagged_daily.category_id.is_none());

        let tagged = db
            .update_goal(UpdateGoalInput {
                id: untagged_daily.id.clone(),
                title: None,
                notes: None,
                category_id: Some(cat.id.clone()),
                parent_id: None,
            })
            .expect("tagging daily task should succeed");
        assert_eq!(tagged.category_id.as_deref(), Some(cat.id.as_str()));

        let untagged_again = db
            .update_goal(UpdateGoalInput {
                id: untagged_daily.id.clone(),
                title: None,
                notes: None,
                category_id: Some("".to_string()),
                parent_id: None,
            })
            .expect("untagging daily task should succeed");
        assert!(untagged_again.category_id.is_none());

        let goal = db
            .create_goal(CreateGoalInput {
                category_id: Some(cat.id),
                parent_id: None,
                level: "yearly".to_string(),
                title: "Run 5k".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: None,
                target_week: None,
                target_date: None,
            })
            .expect("valid goal");

        assert!(db.set_goal_status(&goal.id, "bogus").is_err());
        assert!(db
            .create_check_in(CreateCheckInInput {
                goal_id: goal.id,
                mood_status: None,
                note: "   ".to_string(),
            })
            .is_err());
    }

    #[test]
    fn restores_reversed_four_level_backup_and_handles_cross_year_reschedule() {
        let db = Database::open_in_memory().expect("db1");
        let cat = db
            .create_category(CreateCategoryInput {
                year: 2026,
                name: "Writing ✍️ \"Journal\"".to_string(),
                description: Some("Draft & publish".to_string()),
                paper_style: Some("butter".to_string()),
            })
            .expect("create unicode category");

        let y = db
            .create_goal(CreateGoalInput {
                category_id: Some(cat.id.clone()),
                parent_id: None,
                level: "yearly".to_string(),
                title: "Write a short book".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: None,
                target_week: None,
                target_date: None,
            })
            .expect("yearly");
        let m = db
            .create_goal(CreateGoalInput {
                category_id: Some(cat.id.clone()),
                parent_id: Some(y.id.clone()),
                level: "monthly".to_string(),
                title: "Finish chapter 12".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: Some(12),
                target_week: None,
                target_date: None,
            })
            .expect("monthly");
        let w = db
            .create_goal(CreateGoalInput {
                category_id: Some(cat.id.clone()),
                parent_id: Some(m.id.clone()),
                level: "weekly".to_string(),
                title: "Polish final pages".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: Some(12),
                target_week: Some(5),
                target_date: None,
            })
            .expect("weekly");
        let d = db
            .create_goal(CreateGoalInput {
                category_id: Some(cat.id.clone()),
                parent_id: Some(w.id.clone()),
                level: "daily".to_string(),
                title: "Proofread ending".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: Some(12),
                target_week: Some(5),
                target_date: Some("2026-12-31".to_string()),
            })
            .expect("daily");

        // Reschedule daily task across year boundary (Dec 31 2026 -> Jan 1 2027)
        let moved = db
            .reschedule_goal(RescheduleGoalInput {
                id: d.id.clone(),
                target_year: Some(2027),
                target_month: Some(1),
                target_week: Some(1),
                target_date: Some("2027-01-01".to_string()),
            })
            .expect("cross-year reschedule");
        assert_eq!(moved.target_year, Some(2027));
        assert_eq!(moved.target_date.as_deref(), Some("2027-01-01"));

        // Export, then intentionally reverse the goals array so daily comes BEFORE yearly
        let exported = db.export_backup_json().expect("export");
        let mut parsed: JournalBackup = serde_json::from_str(&exported).expect("parse backup");
        parsed.goals.reverse();
        assert_eq!(parsed.goals[0].level, "daily");
        let reversed_json = serde_json::to_string(&parsed).expect("reserialize");

        // Restoring into a clean DB with foreign_keys=ON must succeed cleanly
        let db2 = Database::open_in_memory().expect("db2");
        let status = db2
            .import_backup_json(&reversed_json)
            .expect("reversed 4-level backup should restore cleanly");
        assert_eq!(status.category_count, 1);
        assert_eq!(status.goal_count, 4);

        // Archive and restore category visibility check
        db2.update_category(UpdateCategoryInput {
            id: cat.id.clone(),
            name: None,
            description: None,
            paper_style: None,
            archived: Some(true),
        })
        .expect("archive");
        assert_eq!(db2.list_categories(2026, false).expect("active").len(), 0);
        assert_eq!(db2.list_categories(2026, true).expect("all").len(), 1);

        // Verify reminder title helpers query the exact target_* columns cleanly
        let month_titles = db2
            .list_active_monthly_objective_titles(2026, 12)
            .expect("monthly titles");
        assert_eq!(month_titles, vec!["Finish chapter 12".to_string()]);
        let week_titles = db2
            .list_active_weekly_goal_titles(2026, 12, 5)
            .expect("weekly titles");
        assert_eq!(week_titles, vec!["Polish final pages".to_string()]);
        let daily_titles = db2
            .list_active_daily_task_titles("2027-01-01")
            .expect("daily titles");
        assert_eq!(daily_titles, vec!["Proofread ending".to_string()]);
    }
}
