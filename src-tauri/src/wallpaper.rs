use base64::Engine;
use std::path::PathBuf;

/// Decodes a PNG data URL (or raw base64 PNG), writes it locally to `output_path`,
/// and applies it as the Windows desktop wallpaper via `SystemParametersInfoW`.
pub fn save_and_apply_wallpaper(png_base64: &str, output_path: PathBuf) -> Result<String, String> {
    let raw_b64 = png_base64
        .trim()
        .strip_prefix("data:image/png;base64,")
        .unwrap_or(png_base64.trim());

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(raw_b64)
        .map_err(|e| format!("Invalid PNG image data: {e}"))?;

    if bytes.len() < 8 || &bytes[0..8] != b"\x89PNG\r\n\x1a\n" {
        return Err("Wallpaper image is not a valid PNG file".to_string());
    }

    if let Some(parent) = output_path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Could not create wallpaper folder: {e}"))?;
    }

    std::fs::write(&output_path, &bytes)
        .map_err(|e| format!("Could not save wallpaper image: {e}"))?;

    apply_os_wallpaper(&output_path)?;

    Ok(output_path.display().to_string())
}

#[cfg(target_os = "windows")]
fn apply_os_wallpaper(path: &std::path::Path) -> Result<(), String> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;

    const SPI_SETDESKWALLPAPER: u32 = 0x0014;
    const SPIF_UPDATEINIFILE: u32 = 0x01;
    const SPIF_SENDCHANGE: u32 = 0x02;

    unsafe extern "system" {
        fn SystemParametersInfoW(
            ui_action: u32,
            ui_param: u32,
            pv_param: *const u16,
            f_win_ini: u32,
        ) -> i32;
    }

    let wide: Vec<u16> = OsStr::new(path)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    let ok = unsafe {
        SystemParametersInfoW(
            SPI_SETDESKWALLPAPER,
            0,
            wide.as_ptr(),
            SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
        )
    };

    if ok == 0 {
        return Err("Windows declined the wallpaper update request.".to_string());
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn apply_os_wallpaper(path: &std::path::Path) -> Result<(), String> {
    let path_str = path
        .to_str()
        .ok_or_else(|| "Wallpaper path contains invalid UTF-8 characters.".to_string())?;
    let escaped = path_str.replace('\\', "\\\\").replace('"', "\\\"");
    let script = format!(
        "tell application \"System Events\" to tell every desktop to set picture to POSIX file \"{escaped}\""
    );
    let output = std::process::Command::new("osascript")
        .arg("-e")
        .arg(&script)
        .output()
        .map_err(|e| format!("Could not run macOS wallpaper command: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "macOS declined the wallpaper update request ({}). You can still click Save PNG and set it in System Settings.",
            stderr.trim()
        ));
    }
    Ok(())
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn apply_os_wallpaper(_path: &std::path::Path) -> Result<(), String> {
    Err("Setting desktop wallpaper automatically is currently supported on Windows and macOS only.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_base64_or_non_png_payload() {
        let tmp = std::env::temp_dir().join("morrow_wallpaper_test_invalid.png");
        assert!(save_and_apply_wallpaper("not-base64!!!", tmp.clone()).is_err());
        let valid_b64_not_png =
            base64::engine::general_purpose::STANDARD.encode(b"hello world");
        let err = save_and_apply_wallpaper(&valid_b64_not_png, tmp).unwrap_err();
        assert!(err.contains("PNG"));
    }
}
