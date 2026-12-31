//! Język programu: rejestr Windows albo zwykły plik ustawień na pozostałych systemach.

use std::sync::atomic::{AtomicBool, Ordering};

use crate::{
    error::{AppError, Result},
    settings,
};

#[cfg(target_os = "windows")]
use windows::Win32::Globalization::GetUserDefaultUILanguage;
#[cfg(target_os = "windows")]
use winreg::{RegKey, enums::HKEY_CURRENT_USER};

#[cfg(target_os = "macos")]
use objc2_foundation::NSLocale;

#[cfg(target_os = "windows")]
const KEY: &str = r"Software\mdWriter\mdWriter";
#[cfg(target_os = "windows")]
const VALUE: &str = "Installer Language";
#[cfg(target_os = "windows")]
const ENGLISH: u16 = 1033;
#[cfg(any(target_os = "windows", test))]
const POLISH: u16 = 1045;

static IS_ENGLISH: AtomicBool = AtomicBool::new(false);

/// Wybiera tekst w bieżącym języku.
pub fn tr(polish: &'static str, english: &'static str) -> &'static str {
    if IS_ENGLISH.load(Ordering::Relaxed) { english } else { polish }
}

fn is_polish_name(language: &str) -> bool {
    language.split(['-', '_']).next().is_some_and(|part| part.eq_ignore_ascii_case("pl"))
}

#[cfg(any(target_os = "windows", test))]
fn is_polish(id: u16) -> bool {
    id & 0x3ff == POLISH & 0x3ff
}

fn supported_language(language: &str) -> Option<&'static str> {
    match language.split(['-', '_']).next() {
        Some(part) if part.eq_ignore_ascii_case("pl") => Some("pl"),
        Some(part) if part.eq_ignore_ascii_case("en") => Some("en"),
        _ => None,
    }
}

#[cfg(target_os = "windows")]
fn registry_language() -> Option<&'static str> {
    let chosen = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(KEY)
        .and_then(|key| key.get_value::<String, _>(VALUE))
        .ok()
        .and_then(|id| id.parse().ok());
    // SAFETY: funkcja nie przyjmuje argumentów i zawsze zwraca identyfikator.
    let id = chosen.unwrap_or_else(|| unsafe { GetUserDefaultUILanguage() });
    Some(if is_polish(id) { "pl" } else { "en" })
}

fn system_language() -> &'static str {
    #[cfg(target_os = "windows")]
    {
        registry_language().unwrap_or("en")
    }
    #[cfg(target_os = "macos")]
    {
        if NSLocale::preferredLanguages()
            .firstObject()
            .is_some_and(|language| is_polish_name(&language.to_string()))
        {
            "pl"
        } else {
            "en"
        }
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let locale = std::env::var("LC_ALL")
            .or_else(|_| std::env::var("LC_MESSAGES"))
            .or_else(|_| std::env::var("LANG"))
            .unwrap_or_default();
        if is_polish_name(&locale) { "pl" } else { "en" }
    }
}

#[tauri::command]
pub fn language() -> &'static str {
    let chosen = settings::language()
        .ok()
        .flatten()
        .as_deref()
        .and_then(supported_language);
    // Instalator Windows nadal udostępnia wybór języka przez rejestr. Pozostałe systemy używają settings.json.
    #[cfg(target_os = "windows")]
    let chosen = registry_language().or(chosen);
    let chosen = chosen.unwrap_or_else(system_language);
    IS_ENGLISH.store(chosen == "en", Ordering::Relaxed);
    chosen
}

#[tauri::command]
pub fn set_language(app: tauri::AppHandle, language: String) -> Result<()> {
    let chosen = supported_language(&language).ok_or_else(|| AppError::other(tr(
        "Nieobsługiwany język programu.",
        "Unsupported application language.",
    )))?;
    #[cfg(target_os = "windows")]
    {
        let id = if chosen == "en" { ENGLISH } else { POLISH };
        let (key, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(KEY)?;
        key.set_value(VALUE, &id.to_string())?;
    }
    settings::save_language(chosen)?;
    IS_ENGLISH.store(chosen == "en", Ordering::Relaxed);
    #[cfg(target_os = "macos")]
    crate::menu::refresh(&app)?;
    #[cfg(not(target_os = "macos"))]
    let _ = app;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognises_polish() {
        assert!(is_polish(POLISH));
        assert!(!is_polish(1033));
        assert!(!is_polish(2057));
    }

    #[test]
    fn recognises_system_locale() {
        assert!(is_polish_name("pl-PL"));
        assert!(is_polish_name("PL_pl.UTF-8"));
        assert!(!is_polish_name("en-US"));
        assert!(!is_polish_name("de-DE"));
    }

    #[test]
    fn accepts_only_supported_languages() {
        assert_eq!(supported_language("pl"), Some("pl"));
        assert_eq!(supported_language("en-GB"), Some("en"));
        assert_eq!(supported_language("de"), None);
    }
}
