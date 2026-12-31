//! Systemowe okna wyboru plików i otwieranie linków.

use std::{fs, path::{Path, PathBuf}};

use rfd::AsyncFileDialog;
use tauri::{AppHandle, WebviewWindow};
use tauri_plugin_opener::OpenerExt;

use crate::{
    error::{AppError, Result},
    lang::tr,
};

fn native_path(path: &Path) -> PathBuf {
    #[cfg(target_os = "macos")]
    // Rzeczywista ścieżka zachowuje prawidłową wielkość liter zarówno na APFS, jak i na wolumenach rozróżniających wielkość liter.
    return fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    #[cfg(not(target_os = "macos"))]
    path.to_path_buf()
}

#[tauri::command]
pub async fn pick_open(window: WebviewWindow) -> Vec<PathBuf> {
    AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(tr("Otwórz", "Open"))
        .add_filter("Markdown", &["md", "markdown", "mdown", "txt"])
        .add_filter(tr("Wszystkie pliki", "All files"), &["*"])
        .pick_files()
        .await
        .unwrap_or_default()
        .into_iter()
        .map(|f| native_path(f.path()))
        .collect()
}

#[tauri::command]
pub async fn pick_save(
    window: WebviewWindow,
    title: String,
    name: String,
    extension: String,
    dir_of: Option<PathBuf>,
) -> Option<PathBuf> {
    let label = match extension.as_str() {
        "md" => "Markdown",
        "html" => tr("Strona HTML", "HTML page"),
        _ => tr("Dokument PDF", "PDF document"),
    };
    let mut dialog = AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(title)
        .set_file_name(format!("{name}.{extension}"))
        .add_filter(label, &[&extension]);
    if let Some(dir) = dir_of.as_deref().and_then(Path::parent) {
        dialog = dialog.set_directory(dir);
    }
    Some(native_path(dialog.save_file().await?.path()))
}

fn is_safe_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    ["https://", "http://", "mailto:"].iter().any(|p| lower.starts_with(p))
}

/// Otwiera adres w domyślnej przeglądarce. Przepuszcza tylko WWW i e-mail,
/// bo systemowe otwieranie adresów może też uruchamiać programy.
#[tauri::command(async)]
pub fn open_url(app: AppHandle, url: String) -> Result<()> {
    if !is_safe_url(&url) {
        return Err(AppError::other(tr(
            "Można otwierać tylko adresy http, https i mailto.",
            "Only http, https and mailto addresses can be opened.",
        )));
    }
    app.opener().open_url(url, None::<&str>).map_err(|_| AppError::other(tr(
        "Nie udało się otworzyć linku.",
        "Could not open the link.",
    )))
}

#[cfg(test)]
mod tests {
    use super::is_safe_url;

    #[test]
    fn only_web_and_mail_links() {
        assert!(is_safe_url("HTTPS://example.com"));
        assert!(is_safe_url("mailto:a@example.com"));
        assert!(!is_safe_url("file:///C:/Windows/System32/calc.exe"));
        assert!(!is_safe_url("C:\\Windows\\System32\\calc.exe"));
        assert!(!is_safe_url("javascript:alert(1)"));
    }
}
