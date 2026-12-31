//! Ustawienia zapisywane w folderze danych użytkownika, niezależne od rejestru Windows.

use std::{fs, path::Path};

use serde::{Deserialize, Serialize};

use crate::error::Result;

#[derive(Default, Deserialize, Serialize)]
struct Settings {
    #[serde(default)]
    language: Option<String>,
}

fn load(path: &Path) -> Result<Settings> {
    match fs::read(path) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes).unwrap_or_default()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Settings::default()),
        Err(error) => Err(error.into()),
    }
}

fn save(path: &Path, settings: &Settings) -> Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let json = serde_json::to_vec_pretty(settings).map_err(|e| crate::error::AppError::other(e.to_string()))?;
    // Najpierw zapis kompletnego pliku tymczasowego, żeby przerwanie nie zostawiło pustych ustawień.
    let temporary = path.with_extension("json.tmp");
    fs::write(&temporary, json)?;
    fs::rename(temporary, path)?;
    Ok(())
}

fn path() -> Result<std::path::PathBuf> {
    Ok(crate::library::data_dir()?.join("settings.json"))
}

pub fn language() -> Result<Option<String>> {
    Ok(load(&path()?)?.language)
}

pub fn save_language(language: &str) -> Result<()> {
    save(&path()?, &Settings { language: Some(language.into()) })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_settings_have_no_language() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(load(&dir.path().join("settings.json")).unwrap().language, None);
    }

    #[test]
    fn language_preference_round_trips() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        save(&path, &Settings { language: Some("pl".into()) }).unwrap();
        assert_eq!(load(&path).unwrap().language.as_deref(), Some("pl"));
    }

    #[test]
    fn damaged_settings_can_be_replaced() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        fs::write(&path, "{uszkodzony plik").unwrap();
        assert_eq!(load(&path).unwrap().language, None);
        save(&path, &Settings { language: Some("en".into()) }).unwrap();
        assert_eq!(load(&path).unwrap().language.as_deref(), Some("en"));
    }
}
