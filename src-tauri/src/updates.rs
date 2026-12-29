use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

pub const DEFAULT_GITHUB_REPO: &str = "RebeccaAyodele/Morrow";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSettings {
    /// Opt-in check on launch (OFF by default to keep strict offline-first privacy).
    pub auto_check: bool,
    /// Public GitHub repository slug in "owner/repo" format.
    pub github_repo: String,
}

impl Default for UpdateSettings {
    fn default() -> Self {
        Self {
            auto_check: false,
            github_repo: DEFAULT_GITHUB_REPO.to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_name: String,
    pub release_notes: String,
    pub release_url: String,
    pub download_url: String,
    pub published_at: Option<String>,
}

pub fn validate_github_repo(repo: &str) -> Result<String, String> {
    let trimmed = repo
        .trim()
        .trim_start_matches("https://github.com/")
        .trim_start_matches("http://github.com/")
        .trim_end_matches('/')
        .trim_end_matches(".git");

    let parts: Vec<&str> = trimmed.split('/').collect();
    if parts.len() != 2 || parts[0].is_empty() || parts[1].is_empty() {
        return Err(
            "Enter your GitHub repository as \"owner/repo\" (for example, yourname/morrow) first."
                .to_string(),
        );
    }

    let valid_part = |s: &str| {
        s.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    };
    if !valid_part(parts[0]) || !valid_part(parts[1]) {
        return Err("GitHub repository contains unsupported characters.".to_string());
    }

    Ok(format!("{}/{}", parts[0], parts[1]))
}

fn parse_semver_core(version: &str) -> Option<(u64, u64, u64, bool)> {
    let cleaned = version.trim().trim_start_matches(['v', 'V']);
    let (core, is_prerelease) = match cleaned.split_once('-') {
        Some((c, _)) => (c, true),
        None => (cleaned, false),
    };
    let nums: Vec<u64> = core
        .split('.')
        .map(|part| part.parse::<u64>().ok())
        .collect::<Option<Vec<_>>>()?;
    if nums.is_empty() || nums.len() > 3 {
        return None;
    }
    let major = nums[0];
    let minor = *nums.get(1).unwrap_or(&0);
    let patch = *nums.get(2).unwrap_or(&0);
    Some((major, minor, patch, is_prerelease))
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    let (Some(cur), Some(lat)) = (parse_semver_core(current), parse_semver_core(latest)) else {
        return false;
    };
    let cur_tuple = (cur.0, cur.1, cur.2);
    let lat_tuple = (lat.0, lat.1, lat.2);
    if lat_tuple != cur_tuple {
        return lat_tuple > cur_tuple;
    }
    // Same numeric version: stable beats prerelease (e.g. 0.2.0 > 0.2.0-beta)
    cur.3 && !lat.3
}

fn pick_platform_installer_url(assets: Option<&Vec<Value>>, fallback_url: &str) -> String {
    #[cfg(target_os = "android")]
    let preferred_exts: &[&str] = &[".apk"];

    #[cfg(target_os = "macos")]
    let preferred_exts: &[&str] = &[".dmg"];

    #[cfg(not(any(target_os = "android", target_os = "macos")))]
    let preferred_exts: &[&str] = &[".exe", ".msi"];

    if let Some(list) = assets {
        for ext in preferred_exts {
            if let Some(url) = list.iter().find_map(|asset| {
                let name = asset.get("name")?.as_str()?.to_lowercase();
                if name.ends_with(ext) {
                    asset
                        .get("browser_download_url")
                        .and_then(|v| v.as_str())
                        .map(String::from)
                } else {
                    None
                }
            }) {
                return url;
            }
        }
    }
    fallback_url.to_string()
}

/// Joplin-style GitHub Releases update check:
/// Fetches public `/releases/latest` metadata only when the user clicks "Check for updates"
/// (or explicitly enables opt-in startup checks). Never sends any personal journal data.
pub async fn check_github_updates(
    current_version: &str,
    github_repo: &str,
) -> Result<UpdateCheckResult, String> {
    let repo = validate_github_repo(github_repo)?;
    let url = format!("https://api.github.com/repos/{repo}/releases/latest");

    let client = Client::builder()
        .timeout(Duration::from_secs(12))
        .user_agent(format!("Morrow/{current_version}"))
        .build()
        .map_err(|e| format!("Could not build HTTP client: {e}"))?;

    let resp = client
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|_| {
            "Could not reach GitHub Releases. Check your internet connection and try again."
                .to_string()
        })?;

    if resp.status().as_u16() == 404 {
        return Err(
            "No published GitHub Release was found for that repository yet.".to_string(),
        );
    }
    if !resp.status().is_success() {
        return Err(format!(
            "GitHub Releases returned status {}.",
            resp.status()
        ));
    }

    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("Could not read release metadata: {e}"))?;

    let tag = body
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();

    if tag.is_empty() {
        return Err("Latest GitHub release is missing a version tag.".to_string());
    }

    let latest_version = tag.trim_start_matches(['v', 'V']).to_string();
    let release_name = body
        .get("name")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(&tag)
        .to_string();
    let release_notes = body
        .get("body")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let release_url = body
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let download_url = pick_platform_installer_url(
        body.get("assets").and_then(|v| v.as_array()),
        &release_url,
    );
    let published_at = body
        .get("published_at")
        .and_then(|v| v.as_str())
        .map(String::from);

    let update_available = is_newer_version(current_version, &latest_version);

    Ok(UpdateCheckResult {
        current_version: current_version.to_string(),
        latest_version,
        update_available,
        release_name,
        release_notes,
        release_url,
        download_url,
        published_at,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_semver_versions_accurately() {
        assert!(is_newer_version("0.1.0", "0.2.0"));
        assert!(is_newer_version("0.1.0", "v1.0.0"));
        assert!(is_newer_version("0.2.0-beta", "0.2.0"));
        assert!(!is_newer_version("0.2.0", "0.2.0"));
        assert!(!is_newer_version("0.2.1", "0.2.0"));
        assert!(!is_newer_version("0.2.0", "not-a-version"));
    }

    #[test]
    fn validates_github_repo_slugs_and_urls() {
        assert_eq!(
            validate_github_repo("alice/morrow").unwrap(),
            "alice/morrow"
        );
        assert_eq!(
            validate_github_repo("https://github.com/alice/morrow/").unwrap(),
            "alice/morrow"
        );
        assert!(validate_github_repo("just-one-word").is_err());
        assert!(validate_github_repo("").is_err());
    }
}
