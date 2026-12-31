use std::fmt;

use serde::Serialize;

use crate::lang::tr;

/// Błąd przekazywany do interfejsu: `kind` rozróżnia przypadki, `message` jest dla użytkownika.
#[derive(Debug, Serialize)]
pub struct AppError {
    pub kind: &'static str,
    pub message: String,
}

pub type Result<T> = std::result::Result<T, AppError>;

impl AppError {
    pub fn new(kind: &'static str, message: impl Into<String>) -> Self {
        Self { kind, message: message.into() }
    }

    pub fn other(message: impl Into<String>) -> Self {
        Self::new("other", message)
    }
}

impl fmt::Display for AppError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl std::error::Error for AppError {}

impl From<tauri::Error> for AppError {
    fn from(error: tauri::Error) -> Self {
        Self::other(error.to_string())
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        use std::io::ErrorKind::*;
        match e.kind() {
            NotFound => Self::new("notFound", tr("Nie znaleziono pliku na dysku.", "File not found on disk.")),
            PermissionDenied => Self::other(tr("Brak dostępu do pliku lub folderu.", "Access to the file or folder was denied.")),
            _ => Self::other(e.to_string()),
        }
    }
}
