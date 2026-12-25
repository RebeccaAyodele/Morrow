use rusqlite::Connection;

pub const LATEST_SCHEMA_VERSION: i32 = 3;

const MIGRATION_V1: &str = r#"
CREATE TABLE IF NOT EXISTS categories (
    id          TEXT PRIMARY KEY,
    year        INTEGER NOT NULL,
    name        TEXT NOT NULL,
    description TEXT,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    paper_style TEXT,
    archived_at TEXT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_categories_year_sort
    ON categories (year, sort_order);

CREATE TABLE IF NOT EXISTS goals (
    id            TEXT PRIMARY KEY,
    category_id   TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    parent_id     TEXT REFERENCES goals(id) ON DELETE CASCADE,
    level         TEXT NOT NULL CHECK (level IN ('yearly', 'monthly', 'weekly', 'daily')),
    title         TEXT NOT NULL,
    notes         TEXT,
    status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'completed', 'rescheduled', 'abandoned')),
    target_year   INTEGER,
    target_month  INTEGER CHECK (target_month IS NULL OR (target_month BETWEEN 1 AND 12)),
    target_week   INTEGER CHECK (target_week IS NULL OR (target_week BETWEEN 1 AND 53)),
    target_date   TEXT,
    sort_order    INTEGER NOT NULL DEFAULT 0,
    completed_at  TEXT,
    abandoned_at  TEXT,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_goals_category_level
    ON goals (category_id, level, sort_order);

CREATE INDEX IF NOT EXISTS idx_goals_parent
    ON goals (parent_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_goals_period
    ON goals (target_year, target_month, target_week, target_date);

CREATE TABLE IF NOT EXISTS check_ins (
    id          TEXT PRIMARY KEY,
    goal_id     TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
    mood_status TEXT,
    note        TEXT NOT NULL,
    created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_check_ins_goal
    ON check_ins (goal_id, created_at);

CREATE TABLE IF NOT EXISTS app_settings (
    key         TEXT PRIMARY KEY,
    value_json  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
"#;

const MIGRATION_V2: &str = r#"
CREATE TABLE IF NOT EXISTS period_reflections (
    id          TEXT PRIMARY KEY,
    year        INTEGER NOT NULL,
    month       INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
    week        INTEGER CHECK (week IS NULL OR (week BETWEEN 1 AND 5)),
    mood_status TEXT,
    note        TEXT NOT NULL,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_period_reflections_lookup
    ON period_reflections (year, month, week);
"#;

// Migration v3: allow unified Weekly & Daily goals without requiring a category_id.
// Categories still own Yearly & Monthly goals, while Weekly & Daily items can carry an optional category tag.
const MIGRATION_V3: &str = r#"
CREATE TABLE goals_v3 (
    id            TEXT PRIMARY KEY,
    category_id   TEXT REFERENCES categories(id) ON DELETE SET NULL,
    parent_id     TEXT REFERENCES goals_v3(id) ON DELETE SET NULL,
    level         TEXT NOT NULL CHECK (level IN ('yearly', 'monthly', 'weekly', 'daily')),
    title         TEXT NOT NULL,
    notes         TEXT,
    status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'completed', 'rescheduled', 'abandoned')),
    target_year   INTEGER,
    target_month  INTEGER CHECK (target_month IS NULL OR (target_month BETWEEN 1 AND 12)),
    target_week   INTEGER CHECK (target_week IS NULL OR (target_week BETWEEN 1 AND 53)),
    target_date   TEXT,
    sort_order    INTEGER NOT NULL DEFAULT 0,
    completed_at  TEXT,
    abandoned_at  TEXT,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);

INSERT INTO goals_v3 (
    id, category_id, parent_id, level, title, notes, status,
    target_year, target_month, target_week, target_date,
    sort_order, completed_at, abandoned_at, created_at, updated_at
)
SELECT
    id, category_id, parent_id, level, title, notes, status,
    target_year, target_month, target_week, target_date,
    sort_order, completed_at, abandoned_at, created_at, updated_at
FROM goals;

DROP TABLE goals;
ALTER TABLE goals_v3 RENAME TO goals;

CREATE INDEX IF NOT EXISTS idx_goals_category_level
    ON goals (category_id, level, sort_order);

CREATE INDEX IF NOT EXISTS idx_goals_parent
    ON goals (parent_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_goals_period
    ON goals (target_year, target_month, target_week, target_date);
"#;

pub fn run_migrations(conn: &mut Connection) -> Result<i32, String> {
    let current_version: i32 = conn
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|e| format!("Failed to read schema version: {e}"))?;

    if current_version < 1 {
        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed to start migration v1 transaction: {e}"))?;
        tx.execute_batch(MIGRATION_V1)
            .map_err(|e| format!("Failed to execute migration v1: {e}"))?;
        tx.pragma_update(None, "user_version", 1)
            .map_err(|e| format!("Failed to update schema version to 1: {e}"))?;
        tx.commit()
            .map_err(|e| format!("Failed to commit migration v1: {e}"))?;
    }

    if current_version < 2 {
        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed to start migration v2 transaction: {e}"))?;
        tx.execute_batch(MIGRATION_V2)
            .map_err(|e| format!("Failed to execute migration v2: {e}"))?;
        tx.pragma_update(None, "user_version", 2)
            .map_err(|e| format!("Failed to update schema version to 2: {e}"))?;
        tx.commit()
            .map_err(|e| format!("Failed to commit migration v2: {e}"))?;
    }

    if current_version < 3 {
        // Official SQLite table-rebuild sequence requires foreign_keys OFF outside the transaction
        conn.execute_batch("PRAGMA foreign_keys = OFF;")
            .map_err(|e| format!("Failed to temporarily disable foreign keys for v3: {e}"))?;

        let migration_result = (|| -> Result<(), String> {
            let tx = conn
                .transaction()
                .map_err(|e| format!("Failed to start migration v3 transaction: {e}"))?;
            tx.execute_batch(MIGRATION_V3)
                .map_err(|e| format!("Failed to execute migration v3: {e}"))?;
            tx.pragma_update(None, "user_version", 3)
                .map_err(|e| format!("Failed to update schema version to 3: {e}"))?;
            tx.commit()
                .map_err(|e| format!("Failed to commit migration v3: {e}"))?;
            Ok(())
        })();

        // Always re-enable foreign keys even on failure
        let _ = conn.execute_batch("PRAGMA foreign_keys = ON;");
        migration_result?;
    }

    Ok(LATEST_SCHEMA_VERSION)
}
