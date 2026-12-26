use crate::db::Database;
use crate::models::JournalBackup;
use base64::Engine;
use chacha20::cipher::{KeyIvInit, StreamCipher};
use chacha20::ChaCha20;
use chrono::Utc;
use hmac::{Hmac, KeyInit, Mac};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use std::io::{Read, Write};
use std::net::{IpAddr, TcpListener, TcpStream, UdpSocket};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use uuid::Uuid;

type HmacSha256 = Hmac<Sha256>;

const ENVELOPE_VERSION: u8 = 1;
const PBKDF2_ITERS: u32 = 40_000;
const MAX_SYNC_BODY_BYTES: usize = 16 * 1024 * 1024; // 16 MiB safety cap

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncMergeStats {
    pub categories_added: usize,
    pub categories_updated: usize,
    pub goals_added: usize,
    pub goals_updated: usize,
    pub reflections_merged: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncHostStatus {
    pub running: bool,
    pub url: Option<String>,
    pub pairing_code: Option<String>,
    pub sync_count: usize,
    pub last_sync_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPeerResult {
    pub peer_url: String,
    pub stats: SyncMergeStats,
    pub synced_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct SyncEnvelopeBody {
    envelope: String,
}

// -----------------------------------------------------------------------------
// End-to-End Authenticated Encryption (PBKDF2-HMAC-SHA256 + ChaCha20 + HMAC-SHA256)
// -----------------------------------------------------------------------------

fn pbkdf2_sha256_64(passphrase: &str, salt: &[u8; 16]) -> ([u8; 32], [u8; 32]) {
    let mut derived = [0u8; 64];
    let pass_bytes = passphrase.as_bytes();

    for block_idx in 1u32..=2u32 {
        let mut mac = HmacSha256::new_from_slice(pass_bytes).expect("HMAC accepts any key size");
        mac.update(salt);
        mac.update(&block_idx.to_be_bytes());
        let mut u: [u8; 32] = mac.finalize().into_bytes().into();
        let mut out = u;

        for _ in 1..PBKDF2_ITERS {
            let mut m = HmacSha256::new_from_slice(pass_bytes).expect("HMAC accepts any key size");
            m.update(&u);
            u = m.finalize().into_bytes().into();
            for i in 0..32 {
                out[i] ^= u[i];
            }
        }

        let offset = ((block_idx - 1) as usize) * 32;
        derived[offset..offset + 32].copy_from_slice(&out);
    }

    let mut enc_key = [0u8; 32];
    let mut mac_key = [0u8; 32];
    enc_key.copy_from_slice(&derived[..32]);
    mac_key.copy_from_slice(&derived[32..64]);
    (enc_key, mac_key)
}

fn normalize_passphrase(passphrase: &str) -> Result<String, String> {
    let trimmed = passphrase.trim();
    if trimmed.len() < 4 {
        return Err("Enter a sync pairing code or passphrase (at least 4 characters).".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn encrypt_payload(plaintext: &[u8], passphrase: &str) -> Result<String, String> {
    let pass = normalize_passphrase(passphrase)?;
    let salt: [u8; 16] = *Uuid::new_v4().as_bytes();
    let nonce_full = Uuid::new_v4();
    let mut nonce = [0u8; 12];
    nonce.copy_from_slice(&nonce_full.as_bytes()[..12]);

    let (enc_key, mac_key) = pbkdf2_sha256_64(&pass, &salt);
    let mut ciphertext = plaintext.to_vec();
    let mut cipher = ChaCha20::new(&enc_key.into(), &nonce.into());
    cipher.apply_keystream(&mut ciphertext);

    let mut mac = HmacSha256::new_from_slice(&mac_key).expect("HMAC accepts any key size");
    mac.update(&[ENVELOPE_VERSION]);
    mac.update(&salt);
    mac.update(&nonce);
    mac.update(&ciphertext);
    let tag: [u8; 32] = mac.finalize().into_bytes().into();

    let mut wire = Vec::with_capacity(1 + 16 + 12 + ciphertext.len() + 32);
    wire.push(ENVELOPE_VERSION);
    wire.extend_from_slice(&salt);
    wire.extend_from_slice(&nonce);
    wire.extend_from_slice(&ciphertext);
    wire.extend_from_slice(&tag);

    Ok(base64::engine::general_purpose::STANDARD.encode(wire))
}

pub fn decrypt_payload(envelope_b64: &str, passphrase: &str) -> Result<Vec<u8>, String> {
    let pass = normalize_passphrase(passphrase)?;
    let wire = base64::engine::general_purpose::STANDARD
        .decode(envelope_b64.trim())
        .map_err(|e| format!("Invalid encrypted sync packet: {e}"))?;

    if wire.len() < 1 + 16 + 12 + 32 {
        return Err("Sync packet is incomplete or corrupted.".to_string());
    }
    if wire[0] != ENVELOPE_VERSION {
        return Err(format!("Unsupported sync packet version: {}", wire[0]));
    }

    let mut salt = [0u8; 16];
    salt.copy_from_slice(&wire[1..17]);
    let mut nonce = [0u8; 12];
    nonce.copy_from_slice(&wire[17..29]);
    let tag_start = wire.len() - 32;
    let ciphertext = &wire[29..tag_start];
    let expected_tag = &wire[tag_start..];

    let (enc_key, mac_key) = pbkdf2_sha256_64(&pass, &salt);
    let mut mac = HmacSha256::new_from_slice(&mac_key).expect("HMAC accepts any key size");
    mac.update(&[ENVELOPE_VERSION]);
    mac.update(&salt);
    mac.update(&nonce);
    mac.update(ciphertext);

    // Constant-time MAC verification before decrypting
    mac.verify_slice(expected_tag)
        .map_err(|_| "Wrong pairing code or passphrase — could not unlock sync data.".to_string())?;

    let mut plaintext = ciphertext.to_vec();
    let mut cipher = ChaCha20::new(&enc_key.into(), &nonce.into());
    cipher.apply_keystream(&mut plaintext);
    Ok(plaintext)
}

// -----------------------------------------------------------------------------
// Local-Network Only URL Validation & LAN IP Detection (Zero Cloud Traffic)
// -----------------------------------------------------------------------------

pub fn validate_local_peer_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    let without_scheme = trimmed
        .strip_prefix("http://")
        .ok_or_else(|| "Local Wi-Fi Sync address must start with http:// (for example, http://192.168.1.42:47821).".to_string())?;

    let host_port = without_scheme.split('/').next().unwrap_or("");
    let host = host_port.split(':').next().unwrap_or("").trim().to_lowercase();
    if host.is_empty() {
        return Err("Enter the local Wi-Fi address shown on your other device.".to_string());
    }

    let is_local_name = host == "localhost" || host.ends_with(".local");
    let is_private_ip = host.parse::<IpAddr>().ok().is_some_and(|ip| match ip {
        IpAddr::V4(v4) => {
            v4.is_private() || v4.is_loopback() || v4.is_link_local()
        }
        IpAddr::V6(v6) => v6.is_loopback(),
    });

    if !is_local_name && !is_private_ip {
        return Err(
            "For privacy, Local Wi-Fi Sync only connects to devices on your local Wi-Fi network (such as 192.168.x.x or 10.x.x.x)."
                .to_string(),
        );
    }

    Ok(format!("http://{host_port}"))
}

fn detect_local_lan_ip() -> String {
    // UDP connect inspects the OS routing table without sending any network packet
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("192.0.2.1:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                let ip = addr.ip();
                if !ip.is_unspecified() {
                    return ip.to_string();
                }
            }
        }
    }
    "127.0.0.1".to_string()
}

fn generate_pairing_code() -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let raw = Uuid::new_v4();
    let bytes = raw.as_bytes();
    let mut chars = String::with_capacity(9);
    for i in 0..8 {
        if i == 4 {
            chars.push('-');
        }
        let idx = (bytes[i] as usize) % ALPHABET.len();
        chars.push(ALPHABET[idx] as char);
    }
    chars
}

// -----------------------------------------------------------------------------
// Ephemeral Local Wi-Fi Sync Host (Off by Default; Active Only While Open)
// -----------------------------------------------------------------------------

struct ActiveHost {
    stop_flag: Arc<AtomicBool>,
    url: String,
    pairing_code: String,
    sync_count: Arc<Mutex<usize>>,
    last_sync_at: Arc<Mutex<Option<String>>>,
}

pub struct SyncHostManager {
    db_path: PathBuf,
    active: Mutex<Option<ActiveHost>>,
}

impl SyncHostManager {
    pub fn new(db_path: PathBuf) -> Self {
        Self {
            db_path,
            active: Mutex::new(None),
        }
    }

    pub fn status(&self) -> SyncHostStatus {
        let guard = self.active.lock().ok();
        match guard.as_deref().and_then(|opt| opt.as_ref()) {
            Some(host) => SyncHostStatus {
                running: !host.stop_flag.load(Ordering::Relaxed),
                url: Some(host.url.clone()),
                pairing_code: Some(host.pairing_code.clone()),
                sync_count: *host.sync_count.lock().unwrap_or_else(|e| e.into_inner()),
                last_sync_at: host
                    .last_sync_at
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .clone(),
            },
            None => SyncHostStatus {
                running: false,
                url: None,
                pairing_code: None,
                sync_count: 0,
                last_sync_at: None,
            },
        }
    }

    pub fn stop(&self) -> SyncHostStatus {
        if let Ok(mut guard) = self.active.lock() {
            if let Some(host) = guard.take() {
                host.stop_flag.store(true, Ordering::Relaxed);
            }
        }
        self.status()
    }

    pub fn start(&self, custom_passphrase: Option<String>) -> Result<SyncHostStatus, String> {
        // Stop any previous listener cleanly
        self.stop();

        let pairing_code = match custom_passphrase {
            Some(p) if !p.trim().is_empty() => normalize_passphrase(&p)?,
            _ => generate_pairing_code(),
        };

        let listener = TcpListener::bind("0.0.0.0:47821")
            .or_else(|_| TcpListener::bind("0.0.0.0:0"))
            .map_err(|e| format!("Could not open local Wi-Fi sync port: {e}"))?;
        listener
            .set_nonblocking(true)
            .map_err(|e| format!("Could not configure sync listener: {e}"))?;

        let port = listener
            .local_addr()
            .map_err(|e| format!("Could not read local sync port: {e}"))?
            .port();
        let lan_ip = detect_local_lan_ip();
        let url = format!("http://{lan_ip}:{port}");

        let stop_flag = Arc::new(AtomicBool::new(false));
        let sync_count = Arc::new(Mutex::new(0usize));
        let last_sync_at = Arc::new(Mutex::new(None));

        let thread_stop = Arc::clone(&stop_flag);
        let thread_count = Arc::clone(&sync_count);
        let thread_last = Arc::clone(&last_sync_at);
        let thread_pass = pairing_code.clone();
        let thread_db_path = self.db_path.clone();

        std::thread::spawn(move || {
            while !thread_stop.load(Ordering::Relaxed) {
                match listener.accept() {
                    Ok((stream, _addr)) => {
                        if handle_sync_connection(stream, &thread_db_path, &thread_pass) {
                            if let Ok(mut c) = thread_count.lock() {
                                *c += 1;
                            }
                            if let Ok(mut ts) = thread_last.lock() {
                                *ts = Some(Utc::now().to_rfc3339());
                            }
                        }
                    }
                    Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        std::thread::sleep(Duration::from_millis(120));
                    }
                    Err(_) => {
                        std::thread::sleep(Duration::from_millis(200));
                    }
                }
            }
        });

        if let Ok(mut guard) = self.active.lock() {
            *guard = Some(ActiveHost {
                stop_flag,
                url,
                pairing_code,
                sync_count,
                last_sync_at,
            });
        }

        Ok(self.status())
    }
}

fn write_http_json(stream: &mut TcpStream, status_line: &str, body: &str) {
    let resp = format!(
        "HTTP/1.1 {status_line}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

fn handle_sync_connection(
    mut stream: TcpStream,
    db_path: &PathBuf,
    passphrase: &str,
) -> bool {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(15)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(15)));

    let mut buf = Vec::new();
    let mut chunk = [0u8; 4096];
    let mut header_end: Option<usize> = None;
    let mut content_length: usize = 0;

    loop {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => {
                buf.extend_from_slice(&chunk[..n]);
                if buf.len() > MAX_SYNC_BODY_BYTES {
                    write_http_json(&mut stream, "413 Payload Too Large", r#"{"error":"Sync payload too large"}"#);
                    return false;
                }
                if header_end.is_none() {
                    if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                        header_end = Some(pos + 4);
                        let headers = String::from_utf8_lossy(&buf[..pos]);
                        for line in headers.lines() {
                            if let Some((k, v)) = line.split_once(':') {
                                if k.eq_ignore_ascii_case("content-length") {
                                    content_length = v.trim().parse::<usize>().unwrap_or(0);
                                }
                            }
                        }
                    }
                }
                if let Some(end) = header_end {
                    if buf.len() >= end + content_length {
                        break;
                    }
                }
            }
            Err(_) => break,
        }
    }

    let Some(end) = header_end else {
        write_http_json(&mut stream, "400 Bad Request", r#"{"error":"Malformed HTTP request"}"#);
        return false;
    };

    let req_line = String::from_utf8_lossy(&buf[..end])
        .lines()
        .next()
        .unwrap_or("")
        .to_string();

    if req_line.starts_with("GET /morrow-ping") {
        write_http_json(&mut stream, "200 OK", r#"{"app":"morrow","sync":true}"#);
        return false;
    }

    if !req_line.starts_with("POST /morrow-sync") {
        write_http_json(&mut stream, "404 Not Found", r#"{"error":"Not found"}"#);
        return false;
    }

    let body_slice = &buf[end..buf.len().min(end + content_length)];
    let req_body: SyncEnvelopeBody = match serde_json::from_slice(body_slice) {
        Ok(b) => b,
        Err(_) => {
            write_http_json(&mut stream, "400 Bad Request", r#"{"error":"Invalid sync request body"}"#);
            return false;
        }
    };

    let plaintext = match decrypt_payload(&req_body.envelope, passphrase) {
        Ok(pt) => pt,
        Err(msg) => {
            let err_json = serde_json::json!({ "error": msg }).to_string();
            write_http_json(&mut stream, "401 Unauthorized", &err_json);
            return false;
        }
    };

    let incoming: JournalBackup = match serde_json::from_slice(&plaintext) {
        Ok(b) => b,
        Err(_) => {
            write_http_json(&mut stream, "400 Bad Request", r#"{"error":"Could not read decrypted journal data"}"#);
            return false;
        }
    };

    let db = match Database::open(db_path.clone()) {
        Ok(d) => d,
        Err(e) => {
            let err_json = serde_json::json!({ "error": e }).to_string();
            write_http_json(&mut stream, "500 Internal Server Error", &err_json);
            return false;
        }
    };

    if let Err(e) = db.merge_sync_bundle(&incoming) {
        let err_json = serde_json::json!({ "error": e }).to_string();
        write_http_json(&mut stream, "500 Internal Server Error", &err_json);
        return false;
    }

    let merged_json = match db.export_backup_json() {
        Ok(j) => j,
        Err(e) => {
            let err_json = serde_json::json!({ "error": e }).to_string();
            write_http_json(&mut stream, "500 Internal Server Error", &err_json);
            return false;
        }
    };

    let response_envelope = match encrypt_payload(merged_json.as_bytes(), passphrase) {
        Ok(env) => env,
        Err(e) => {
            let err_json = serde_json::json!({ "error": e }).to_string();
            write_http_json(&mut stream, "500 Internal Server Error", &err_json);
            return false;
        }
    };

    let ok_json = serde_json::to_string(&SyncEnvelopeBody {
        envelope: response_envelope,
    })
    .unwrap_or_default();
    write_http_json(&mut stream, "200 OK", &ok_json);
    true
}

// -----------------------------------------------------------------------------
// Local Wi-Fi Sync Client (Connects to Another Morrow Device on Same Wi-Fi)
// -----------------------------------------------------------------------------

pub async fn sync_with_peer(
    db: &Database,
    peer_url: &str,
    passphrase: &str,
) -> Result<SyncPeerResult, String> {
    let clean_url = validate_local_peer_url(peer_url)?;
    let clean_pass = normalize_passphrase(passphrase)?;

    let local_json = db.export_backup_json()?;
    let encrypted = encrypt_payload(local_json.as_bytes(), &clean_pass)?;

    let client = Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| format!("Could not create sync client: {e}"))?;

    let resp = client
        .post(format!("{clean_url}/morrow-sync"))
        .json(&SyncEnvelopeBody {
            envelope: encrypted,
        })
        .send()
        .await
        .map_err(|_| {
            "Could not reach the other device. Make sure both devices are on the same Wi-Fi and Local Sync is open on the host device."
                .to_string()
        })?;

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        if status.as_u16() == 401 {
            return Err("Wrong pairing code or passphrase — check the code shown on the other device.".to_string());
        }
        return Err(format!("Other device rejected sync ({status}): {text}"));
    }

    let body: SyncEnvelopeBody = resp
        .json()
        .await
        .map_err(|e| format!("Invalid response from peer device: {e}"))?;

    let merged_bytes = decrypt_payload(&body.envelope, &clean_pass)?;
    let merged_backup: JournalBackup = serde_json::from_slice(&merged_bytes)
        .map_err(|e| format!("Could not decode synced journal: {e}"))?;

    let stats = db.merge_sync_bundle(&merged_backup)?;

    Ok(SyncPeerResult {
        peer_url: clean_url,
        stats,
        synced_at: Utc::now().to_rfc3339(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{CreateCategoryInput, CreateGoalInput};

    #[test]
    fn encrypt_decrypt_roundtrip_and_rejects_wrong_passphrase_or_tampering() {
        let msg = b"Morrow private journal payload 2026";
        let env = encrypt_payload(msg, "K7M4-P9XR").expect("encrypt should succeed");

        let decrypted = decrypt_payload(&env, "K7M4-P9XR").expect("decrypt should succeed");
        assert_eq!(decrypted, msg);

        // Wrong passphrase must fail MAC verification
        assert!(decrypt_payload(&env, "WRONG-CODE").is_err());

        // Flipping a byte in the ciphertext must fail MAC verification
        let mut raw = base64::engine::general_purpose::STANDARD
            .decode(&env)
            .unwrap();
        let mid = raw.len() / 2;
        raw[mid] ^= 0xFF;
        let tampered = base64::engine::general_purpose::STANDARD.encode(raw);
        assert!(decrypt_payload(&tampered, "K7M4-P9XR").is_err());
    }

    #[test]
    fn rejects_non_local_public_urls_for_local_wifi_sync() {
        assert!(validate_local_peer_url("http://192.168.1.42:47821").is_ok());
        assert!(validate_local_peer_url("http://10.0.0.5:47821").is_ok());
        assert!(validate_local_peer_url("http://127.0.0.1:47821").is_ok());
        assert!(validate_local_peer_url("https://example.com").is_err());
        assert!(validate_local_peer_url("http://8.8.8.8:47821").is_err());
    }

    #[test]
    fn two_way_merge_combines_edits_from_laptop_and_phone_without_data_loss() {
        let laptop = Database::open_in_memory().expect("laptop db");
        let phone = Database::open_in_memory().expect("phone db");

        let cat = laptop
            .create_category(CreateCategoryInput {
                year: 2026,
                name: "Health".to_string(),
                description: None,
                paper_style: Some("sage".to_string()),
            })
            .expect("laptop category");

        laptop
            .create_goal(CreateGoalInput {
                category_id: Some(cat.id.clone()),
                parent_id: None,
                level: "yearly".to_string(),
                title: "Run 5k".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: None,
                target_week: None,
                target_date: None,
            })
            .expect("laptop yearly");

        // Phone independently adds an untagged daily task
        phone
            .create_goal(CreateGoalInput {
                category_id: None,
                parent_id: None,
                level: "daily".to_string(),
                title: "Evening walk".to_string(),
                notes: None,
                target_year: Some(2026),
                target_month: Some(12),
                target_week: Some(4),
                target_date: Some("2026-12-26".to_string()),
            })
            .expect("phone daily");

        // Phone -> Laptop merge, then Laptop -> Phone merge
        let phone_bundle = phone.export_backup_struct().unwrap();
        let s1 = laptop.merge_sync_bundle(&phone_bundle).unwrap();
        assert_eq!(s1.goals_added, 1);

        let merged_bundle = laptop.export_backup_struct().unwrap();
        let s2 = phone.merge_sync_bundle(&merged_bundle).unwrap();
        assert_eq!(s2.categories_added, 1);
        assert_eq!(s2.goals_added, 1);

        // Both devices now have both goals and the category!
        assert_eq!(laptop.get_status().unwrap().goal_count, 2);
        assert_eq!(phone.get_status().unwrap().goal_count, 2);
        assert_eq!(phone.get_status().unwrap().category_count, 1);
    }
}
