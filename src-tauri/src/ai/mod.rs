use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::time::Duration;

#[cfg(not(any(target_os = "android", target_os = "ios")))]
const KEYRING_SERVICE: &str = "com.morrow.desktop";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConfig {
    pub mode: String, // "off" | "ollama" | "external"
    pub ollama_url: String,
    pub ollama_model: String,
    pub external_provider: String, // "openai" | "gemini" | "anthropic"
    pub external_model: String,
    pub external_base_url: String,
    pub external_consent_granted: bool,
}

impl Default for AiConfig {
    fn default() -> Self {
        Self {
            mode: "off".to_string(),
            ollama_url: "http://127.0.0.1:11434".to_string(),
            ollama_model: String::new(),
            external_provider: "openai".to_string(),
            external_model: "gpt-4o-mini".to_string(),
            external_base_url: String::new(),
            external_consent_granted: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConfigView {
    pub config: AiConfig,
    pub has_api_key: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSuggestRequest {
    pub category_name: String,
    pub category_description: Option<String>,
    pub target_level: String, // "yearly" | "monthly" | "weekly" | "daily"
    pub period_label: String,
    pub parent_context: Vec<String>,
    pub existing_items: Vec<String>,
    pub user_hint: Option<String>,
    pub draft_prefix: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSuggestResponse {
    pub suggestions: Vec<String>,
    pub provider_label: String,
}

// -----------------------------------------------------------------------------
// Secure Local API Key Helpers (never stored in SQLite or JSON backups)
// -----------------------------------------------------------------------------

fn key_account(provider: &str) -> String {
    format!("ai_api_key_{}", provider.trim().to_lowercase())
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn set_provider_api_key(provider: &str, api_key: &str) -> Result<(), String> {
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        return Err("API key cannot be empty".to_string());
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, &key_account(provider))
        .map_err(|e| format!("Could not access OS credential store: {e}"))?;
    entry
        .set_password(trimmed)
        .map_err(|e| format!("Could not store API key securely: {e}"))?;
    Ok(())
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn clear_provider_api_key(provider: &str) -> Result<(), String> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, &key_account(provider))
        .map_err(|e| format!("Could not access OS credential store: {e}"))?;
    match entry.delete_credential() {
        Ok(()) => Ok(()),
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Could not remove API key: {e}")),
    }
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn has_provider_api_key(provider: &str) -> bool {
    let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, &key_account(provider)) else {
        return false;
    };
    matches!(entry.get_password(), Ok(v) if !v.trim().is_empty())
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn get_provider_api_key(provider: &str) -> Result<String, String> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, &key_account(provider))
        .map_err(|e| format!("Could not access OS credential store: {e}"))?;
    let secret = entry
        .get_password()
        .map_err(|_| "No API key saved for this provider yet. Add your key in Settings.".to_string())?;
    let trimmed = secret.trim().to_string();
    if trimmed.is_empty() {
        return Err("Saved API key is empty. Please re-enter it in Settings.".to_string());
    }
    Ok(trimmed)
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn mobile_key_path(provider: &str) -> Result<std::path::PathBuf, String> {
    let base = std::env::temp_dir()
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(std::env::temp_dir);
    let dir = base.join("morrow_keys");
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Could not prepare private key folder: {e}"))?;
    Ok(dir.join(format!("{}.key", key_account(provider))))
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn set_provider_api_key(provider: &str, api_key: &str) -> Result<(), String> {
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        return Err("API key cannot be empty".to_string());
    }
    let path = mobile_key_path(provider)?;
    std::fs::write(&path, trimmed.as_bytes())
        .map_err(|e| format!("Could not store API key: {e}"))
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn clear_provider_api_key(provider: &str) -> Result<(), String> {
    if let Ok(path) = mobile_key_path(provider) {
        let _ = std::fs::remove_file(path);
    }
    Ok(())
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn has_provider_api_key(provider: &str) -> bool {
    mobile_key_path(provider)
        .ok()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .is_some_and(|s| !s.trim().is_empty())
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn get_provider_api_key(provider: &str) -> Result<String, String> {
    let path = mobile_key_path(provider)?;
    let secret = std::fs::read_to_string(path)
        .map_err(|_| "No API key saved for this provider yet. Add your key in Settings.".to_string())?;
    let trimmed = secret.trim().to_string();
    if trimmed.is_empty() {
        return Err("Saved API key is empty. Please re-enter it in Settings.".to_string());
    }
    Ok(trimmed)
}

// -----------------------------------------------------------------------------
// Privacy Gate & Dedicated System / User Prompt Builders
// -----------------------------------------------------------------------------

pub fn validate_ai_config(config: &AiConfig) -> Result<(), String> {
    match config.mode.as_str() {
        "off" => Err("AI companion is turned off. Enable it in Settings & Profile first.".to_string()),
        "ollama" => {
            if config.ollama_model.trim().is_empty() {
                return Err("Please pick an Ollama model in Settings & Profile first.".to_string());
            }
            Ok(())
        }
        "external" => {
            if !config.external_consent_granted {
                return Err(
                    "External AI consent has not been granted. Please review and approve privacy consent in Settings first."
                        .to_string(),
                );
            }
            if config.external_model.trim().is_empty() {
                return Err("Please enter a model name in Settings & Profile.".to_string());
            }
            Ok(())
        }
        other => Err(format!("Unknown AI mode: {other}")),
    }
}

pub fn build_system_prompt(target_level: &str) -> String {
    let level_guidance = match target_level {
        "yearly" => {
            "Focus on meaningful annual milestones or lasting habits that give clear direction for the whole year."
        }
        "monthly" => {
            "Focus on realistic 1-month checkpoints or concrete mini-projects that noticeably move the user's yearly resolutions forward."
        }
        "weekly" => {
            "Focus on calm, achievable weekly commitments that fit inside 7 normal days without causing burnout."
        }
        "daily" => {
            "Focus on small, concrete 15-to-45-minute actions the user can genuinely finish in a single day."
        }
        _ => "Focus on clear, realistic personal planning steps.",
    };

    format!(
        "You are Morrow's calm, practical personal journal planning companion.\n\
         {level_guidance}\n\n\
         Strict output rules:\n\
         - Return ONLY 4 distinct suggestions.\n\
         - Put one suggestion per line starting with \"- \".\n\
         - Keep each suggestion plain text under 14 words.\n\
         - Do NOT use markdown bold, italics, headings, or code formatting.\n\
         - Do NOT write an intro sentence, closing remark, or corporate jargon."
    )
}

pub fn build_user_prompt(req: &AiSuggestRequest) -> String {
    let level_label = match req.target_level.as_str() {
        "yearly" => "yearly resolutions",
        "monthly" => "monthly objectives",
        "weekly" => "weekly goals",
        "daily" => "daily tasks",
        _ => "steps",
    };

    let mut prompt = format!(
        "Category: {}\nTime period: {}\nNeeded: 4 {level_label}\n",
        req.category_name.trim(),
        req.period_label.trim()
    );

    if let Some(desc) = &req.category_description {
        if !desc.trim().is_empty() {
            prompt.push_str(&format!("Category note: {}\n", desc.trim()));
        }
    }

    if !req.parent_context.is_empty() {
        prompt.push_str("\nBigger goals these should support:\n");
        for item in req.parent_context.iter().take(8) {
            prompt.push_str(&format!("- {item}\n"));
        }
    }

    if !req.existing_items.is_empty() {
        prompt.push_str("\nAlready written on this page (do not repeat):\n");
        for item in req.existing_items.iter().take(10) {
            prompt.push_str(&format!("- {item}\n"));
        }
    }

    if let Some(prefix) = &req.draft_prefix {
        let trimmed = prefix.trim();
        if !trimmed.is_empty() {
            prompt.push_str(&format!(
                "\nThe user has started typing: \"{trimmed}\"\n\
                 Each of the 4 suggestions MUST start with \"{trimmed}\" and naturally complete that exact thought.\n"
            ));
        }
    }

    if let Some(hint) = &req.user_hint {
        if !hint.trim().is_empty() {
            prompt.push_str(&format!("\nUser note: {}\n", hint.trim()));
        }
    }

    prompt
}

// -----------------------------------------------------------------------------
// Resilient Suggestion Parser (strips markdown bold/italic/code/checkboxes)
// -----------------------------------------------------------------------------

pub fn parse_suggestions(raw: &str) -> Vec<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }

    // Try JSON array of strings (including inside a fenced ```json block)
    let unfenced = strip_code_fence(trimmed);
    if let Ok(arr) = serde_json::from_str::<Vec<String>>(unfenced) {
        return clean_items(arr.into_iter().map(|s| strip_markdown(&s)).collect());
    }

    let lines: Vec<String> = unfenced
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .filter(|line| !line.starts_with("```"))
        .map(|line| {
            let mut s = line.trim_start_matches(['-', '*', '•', '–', '—', '#']).trim();
            // Strip markdown checkboxes like "[ ] " or "[x] "
            if s.starts_with("[ ]") || s.starts_with("[x]") || s.starts_with("[X]") {
                s = s[3..].trim();
            }
            // Strip leading "1. " or "1) "
            if let Some(rest) = strip_leading_number(s) {
                s = rest;
            }
            strip_markdown(s)
        })
        .collect();

    clean_items(lines)
}

fn strip_code_fence(s: &str) -> &str {
    let trimmed = s.trim();
    if let Some(after_open) = trimmed.strip_prefix("```") {
        let body = match after_open.find('\n') {
            Some(idx) => &after_open[idx + 1..],
            None => after_open,
        };
        return body.trim_end_matches("```").trim();
    }
    trimmed
}

fn strip_markdown(input: &str) -> String {
    let cleaned = input
        .replace("**", "")
        .replace("__", "")
        .replace('`', "");
    // Remove single wrapping *italic* markers without hurting normal text
    let mut out = String::with_capacity(cleaned.len());
    let chars: Vec<char> = cleaned.chars().collect();
    for (i, &ch) in chars.iter().enumerate() {
        if ch == '*' {
            let prev_space = i == 0 || chars[i - 1].is_whitespace();
            let next_space = i + 1 == chars.len() || chars[i + 1].is_whitespace();
            // Skip emphasis asterisks adjacent to a word boundary
            if prev_space != next_space || (prev_space && next_space) {
                continue;
            }
        }
        out.push(ch);
    }
    out.trim().trim_matches('"').trim().to_string()
}

fn strip_leading_number(s: &str) -> Option<&str> {
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i > 0 && i < bytes.len() && (bytes[i] == b'.' || bytes[i] == b')') {
        return Some(s[i + 1..].trim());
    }
    None
}

fn clean_items(items: Vec<String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for item in items {
        let cleaned = item.trim().to_string();
        if cleaned.len() < 3 || cleaned.len() > 160 {
            continue;
        }
        let lower = cleaned.to_lowercase();
        if lower.starts_with("here are")
            || lower.starts_with("sure")
            || lower.starts_with("certainly")
            || lower.ends_with(':')
        {
            continue;
        }
        if !out.iter().any(|existing| existing.eq_ignore_ascii_case(&cleaned)) {
            out.push(cleaned);
        }
        if out.len() >= 6 {
            break;
        }
    }
    out
}

// -----------------------------------------------------------------------------
// Local Ollama & External Provider HTTP Calls
// -----------------------------------------------------------------------------

pub async fn list_ollama_models(ollama_url: &str) -> Result<Vec<String>, String> {
    let base = ollama_url.trim().trim_end_matches('/');
    let url = format!("{base}/api/tags");

    let client = Client::builder()
        .timeout(Duration::from_secs(5))
        .build()
        .map_err(|e| format!("Could not create HTTP client: {e}"))?;

    let resp = client.get(&url).send().await.map_err(|_| {
        "Could not reach local Ollama at that address. Make sure Ollama is installed and running."
            .to_string()
    })?;

    if !resp.status().is_success() {
        return Err(format!("Ollama returned status {}", resp.status()));
    }

    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("Unexpected response from Ollama: {e}"))?;

    let mut models: Vec<String> = body
        .get("models")
        .and_then(|m| m.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| item.get("name").and_then(|n| n.as_str()).map(String::from))
                .collect()
        })
        .unwrap_or_default();

    models.sort();
    Ok(models)
}

pub async fn suggest_goals(
    config: &AiConfig,
    req: &AiSuggestRequest,
) -> Result<AiSuggestResponse, String> {
    validate_ai_config(config)?;
    let system_prompt = build_system_prompt(&req.target_level);
    let user_prompt = build_user_prompt(req);

    let (raw_text, provider_label) = match config.mode.as_str() {
        "ollama" => {
            let text = call_ollama(
                &config.ollama_url,
                &config.ollama_model,
                &system_prompt,
                &user_prompt,
            )
            .await?;
            (text, format!("Local Ollama ({})", config.ollama_model))
        }
        "external" => {
            let api_key = get_provider_api_key(&config.external_provider)?;
            match config.external_provider.as_str() {
                "openai" => {
                    let text = call_openai_compatible(
                        &config.external_base_url,
                        &config.external_model,
                        &api_key,
                        &system_prompt,
                        &user_prompt,
                    )
                    .await?;
                    (text, format!("OpenAI ({})", config.external_model))
                }
                "gemini" => {
                    let text = call_gemini(
                        &config.external_model,
                        &api_key,
                        &system_prompt,
                        &user_prompt,
                    )
                    .await?;
                    (text, format!("Gemini ({})", config.external_model))
                }
                "anthropic" => {
                    let text = call_anthropic(
                        &config.external_model,
                        &api_key,
                        &system_prompt,
                        &user_prompt,
                    )
                    .await?;
                    (text, format!("Anthropic ({})", config.external_model))
                }
                other => return Err(format!("Unsupported external provider: {other}")),
            }
        }
        _ => return Err("AI companion is turned off.".to_string()),
    };

    let suggestions = parse_suggestions(&raw_text);
    if suggestions.is_empty() {
        return Err(
            "The model replied, but no usable suggestions could be parsed. Try again.".to_string(),
        );
    }

    Ok(AiSuggestResponse {
        suggestions,
        provider_label,
    })
}

async fn call_ollama(
    base_url: &str,
    model: &str,
    system_prompt: &str,
    user_prompt: &str,
) -> Result<String, String> {
    let url = format!("{}/api/chat", base_url.trim().trim_end_matches('/'));
    let client = Client::builder()
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let resp = client
        .post(&url)
        .json(&json!({
            "model": model,
            "stream": false,
            "messages": [
                { "role": "system", "content": system_prompt },
                { "role": "user", "content": user_prompt }
            ]
        }))
        .send()
        .await
        .map_err(|_| {
            "Could not reach local Ollama. Make sure Ollama is running on your computer.".to_string()
        })?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_text = resp.text().await.unwrap_or_default();
        return Err(format!("Ollama error ({status}): {err_text}"));
    }

    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("Failed to read Ollama response: {e}"))?;

    body.pointer("/message/content")
        .and_then(|v| v.as_str())
        .map(String::from)
        .ok_or_else(|| "Ollama returned an empty response.".to_string())
}

async fn call_openai_compatible(
    custom_base_url: &str,
    model: &str,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
) -> Result<String, String> {
    let base = if custom_base_url.trim().is_empty() {
        "https://api.openai.com/v1"
    } else {
        custom_base_url.trim().trim_end_matches('/')
    };
    let url = format!("{base}/chat/completions");

    let client = Client::builder()
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let resp = client
        .post(&url)
        .bearer_auth(api_key)
        .json(&json!({
            "model": model,
            "temperature": 0.7,
            "messages": [
                { "role": "system", "content": system_prompt },
                { "role": "user", "content": user_prompt }
            ]
        }))
        .send()
        .await
        .map_err(|e| format!("Network request failed: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_text = resp.text().await.unwrap_or_default();
        return Err(format!("Provider returned {status}: {err_text}"));
    }

    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("Failed to decode provider response: {e}"))?;

    body.pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .map(String::from)
        .ok_or_else(|| "Provider returned an empty message.".to_string())
}

async fn call_gemini(
    model: &str,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
) -> Result<String, String> {
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent",
        model.trim()
    );
    let client = Client::builder()
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let resp = client
        .post(&url)
        .header("x-goog-api-key", api_key)
        .json(&json!({
            "systemInstruction": {
                "parts": [{ "text": system_prompt }]
            },
            "contents": [
                { "role": "user", "parts": [{ "text": user_prompt }] }
            ]
        }))
        .send()
        .await
        .map_err(|e| format!("Gemini request failed: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_text = resp.text().await.unwrap_or_default();
        return Err(format!("Gemini returned {status}: {err_text}"));
    }

    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("Failed to decode Gemini response: {e}"))?;

    body.pointer("/candidates/0/content/parts/0/text")
        .and_then(|v| v.as_str())
        .map(String::from)
        .ok_or_else(|| "Gemini returned an empty response.".to_string())
}

async fn call_anthropic(
    model: &str,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
) -> Result<String, String> {
    let client = Client::builder()
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let resp = client
        .post("https://api.anthropic.com/v1/messages")
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .json(&json!({
            "model": model.trim(),
            "max_tokens": 400,
            "system": system_prompt,
            "messages": [
                { "role": "user", "content": user_prompt }
            ]
        }))
        .send()
        .await
        .map_err(|e| format!("Anthropic request failed: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_text = resp.text().await.unwrap_or_default();
        return Err(format!("Anthropic returned {status}: {err_text}"));
    }

    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("Failed to decode Anthropic response: {e}"))?;

    body.pointer("/content/0/text")
        .and_then(|v| v.as_str())
        .map(String::from)
        .ok_or_else(|| "Anthropic returned an empty response.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enforces_privacy_consent_gate_and_validates_modes() {
        let off = AiConfig::default();
        assert!(validate_ai_config(&off).is_err());

        let ollama_no_model = AiConfig {
            mode: "ollama".to_string(),
            ollama_model: "   ".to_string(),
            ..AiConfig::default()
        };
        assert!(validate_ai_config(&ollama_no_model).is_err());

        let ollama_ok = AiConfig {
            mode: "ollama".to_string(),
            ollama_model: "llama3.2".to_string(),
            ..AiConfig::default()
        };
        assert!(validate_ai_config(&ollama_ok).is_ok());

        let unconsented = AiConfig {
            mode: "external".to_string(),
            external_provider: "openai".to_string(),
            external_model: "gpt-4o-mini".to_string(),
            external_consent_granted: false,
            ..AiConfig::default()
        };
        let err = validate_ai_config(&unconsented).unwrap_err();
        assert!(err.to_lowercase().contains("consent"));

        let consented_no_model = AiConfig {
            external_consent_granted: true,
            external_model: "".to_string(),
            ..unconsented.clone()
        };
        assert!(validate_ai_config(&consented_no_model).is_err());

        let consented = AiConfig {
            external_consent_granted: true,
            ..unconsented
        };
        assert!(validate_ai_config(&consented).is_ok());

        let unknown = AiConfig {
            mode: "magic".to_string(),
            ..AiConfig::default()
        };
        assert!(validate_ai_config(&unknown).is_err());
    }

    #[test]
    fn tailors_system_prompt_per_hierarchy_level() {
        let yearly = build_system_prompt("yearly");
        let monthly = build_system_prompt("monthly");
        let weekly = build_system_prompt("weekly");
        let daily = build_system_prompt("daily");

        assert!(yearly.contains("annual milestones"));
        assert!(monthly.contains("1-month checkpoints"));
        assert!(weekly.contains("7 normal days"));
        assert!(daily.contains("15-to-45-minute"));
        assert!(daily.contains("Do NOT use markdown bold"));
    }

    #[test]
    fn strips_markdown_checkboxes_code_fences_and_duplicates() {
        let messy = "\
Sure! Here are some ideas:\n\
- **Read 15 pages** before sleep\n\
- [ ] Finish `Chapter 2` notes\n\
- *Walk* for 20 minutes after lunch\n\
- __Stretch__ for 10 minutes\n\
- **Read 15 pages** before sleep";
        let parsed = parse_suggestions(messy);
        assert_eq!(
            parsed,
            vec![
                "Read 15 pages before sleep",
                "Finish Chapter 2 notes",
                "Walk for 20 minutes after lunch",
                "Stretch for 10 minutes",
            ]
        );

        let fenced_json = "```json\n[\"**Save $50** this week\", \"Review `budget`\"]\n```";
        assert_eq!(
            parse_suggestions(fenced_json),
            vec!["Save $50 this week", "Review budget"]
        );

        assert!(parse_suggestions("   \n  ").is_empty());
    }
}
