//! Natywne menu macOS i kolejka poleceń do czasu gotowości interfejsu.

use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex, OnceLock,
};

use tauri::{
    menu::{Menu, MenuItem, MenuItemBuilder, PredefinedMenuItem, Submenu},
    AppHandle, Emitter, Manager, WebviewWindow,
};

use objc2::{
    ffi::class_addMethod,
    runtime::{AnyObject, Imp, Sel},
    sel, MainThreadMarker,
};
use objc2_app_kit::{NSApplication, NSApplicationTerminateReply};

use crate::{
    error::{AppError, Result},
    lang::tr,
};

static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();

#[derive(Default)]
pub struct MenuState {
    frontend_ready: AtomicBool,
    pending: Mutex<Vec<String>>,
}

fn item(app: &AppHandle, id: &str, label: &str, accelerator: Option<&str>) -> Result<MenuItem<tauri::Wry>> {
    let mut builder = MenuItemBuilder::with_id(id, label);
    if let Some(accelerator) = accelerator {
        builder = builder.accelerator(accelerator);
    }
    builder.build(app).map_err(|error| AppError::other(error.to_string()))
}

fn build(app: &AppHandle) -> Result<Menu<tauri::Wry>> {
    let quit = item(app, "quit", tr("Zakończ mdWriter", "Quit mdWriter"), Some("Cmd+Q"))?;
    let application = Submenu::with_items(app, "mdWriter", true, &[
        &PredefinedMenuItem::about(app, Some(tr("O mdWriter", "About mdWriter")), None)?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::services(app, Some(tr("Usługi", "Services")))?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::hide(app, Some(tr("Ukryj mdWriter", "Hide mdWriter")))?,
        &PredefinedMenuItem::hide_others(app, Some(tr("Ukryj pozostałe", "Hide Others")))?,
        &PredefinedMenuItem::show_all(app, Some(tr("Pokaż wszystko", "Show All")))?,
        &PredefinedMenuItem::separator(app)?,
        &quit,
    ]).map_err(|error| AppError::other(error.to_string()))?;

    let new_file = item(app, "newFile", tr("Nowy plik", "New file"), Some("Cmd+N"))?;
    let open = item(app, "open", tr("Otwórz…", "Open…"), Some("Cmd+O"))?;
    let save = item(app, "save", tr("Zapisz", "Save"), Some("Cmd+S"))?;
    let save_as = item(app, "saveAs", tr("Zapisz jako…", "Save as…"), Some("Cmd+Shift+S"))?;
    let export_html = item(app, "exportHtml", tr("Eksport do HTML", "Export to HTML"), None)?;
    let export_pdf = item(app, "exportPdf", tr("Eksport do PDF", "Export to PDF"), None)?;
    let file = Submenu::with_items(app, tr("Plik", "File"), true, &[
        &new_file, &open, &PredefinedMenuItem::separator(app)?, &save, &save_as,
        &PredefinedMenuItem::separator(app)?, &export_html, &export_pdf,
    ]).map_err(|error| AppError::other(error.to_string()))?;

    let undo = item(app, "undo", tr("Cofnij", "Undo"), Some("Cmd+Z"))?;
    let redo = item(app, "redo", tr("Ponów", "Redo"), Some("Cmd+Shift+Z"))?;
    let bold = item(app, "bold", tr("Pogrubienie", "Bold"), Some("Cmd+B"))?;
    let italic = item(app, "italic", tr("Kursywa", "Italic"), Some("Cmd+I"))?;
    let link = item(app, "link", tr("Wstaw odnośnik", "Insert link"), Some("Cmd+K"))?;
    let edit = Submenu::with_items(app, tr("Edycja", "Edit"), true, &[
        &undo, &redo, &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::cut(app, Some(tr("Wytnij", "Cut")))?,
        &PredefinedMenuItem::copy(app, Some(tr("Kopiuj", "Copy")))?,
        &PredefinedMenuItem::paste(app, Some(tr("Wklej", "Paste")))?,
        &PredefinedMenuItem::select_all(app, Some(tr("Zaznacz wszystko", "Select All")))?,
        &PredefinedMenuItem::separator(app)?, &bold, &italic, &link,
    ]).map_err(|error| AppError::other(error.to_string()))?;

    let fullscreen = item(app, "fullscreen", tr("Przełącz pełny ekran", "Toggle fullscreen"), Some("Ctrl+Cmd+F"))?;
    let window = Submenu::with_items(app, tr("Okno", "Window"), true, &[
        &PredefinedMenuItem::minimize(app, Some(tr("Minimalizuj", "Minimize")))?,
        &PredefinedMenuItem::close_window(app, Some(tr("Zamknij okno", "Close window")))?,
        &fullscreen,
    ]).map_err(|error| AppError::other(error.to_string()))?;

    Menu::with_items(app, &[&application, &file, &edit, &window])
        .map_err(|error| AppError::other(error.to_string()))
}

pub fn install(app: &AppHandle) -> Result<()> {
    let _ = app.set_menu(build(app)?).map_err(|error| AppError::other(error.to_string()))?;
    app.on_menu_event(|app, event| {
        if let Err(error) = dispatch(app, event.id().as_ref()) {
            log::error!("menu macOS: {}", error.message);
        }
    });
    Ok(())
}

pub fn refresh(app: &AppHandle) -> Result<()> {
    let _ = app.set_menu(build(app)?).map_err(|error| AppError::other(error.to_string()))?;
    Ok(())
}

pub fn dispatch(app: &AppHandle, action: &str) -> Result<()> {
    let state = app.state::<MenuState>();
    let window = app.get_webview_window("main");
    if action == "quit" && (window.is_none() || !state.frontend_ready.load(Ordering::SeqCst)) {
        // Jeżeli nie ma jeszcze edytora, nie ma nowych szkiców do utraty. Zapisane dane pozostają na dysku.
        app.exit(0);
        return Ok(());
    }
    if state.frontend_ready.load(Ordering::SeqCst) && let Some(window) = window {
        return window.emit("menu-action", action).map_err(|error| AppError::other(error.to_string()));
    }
    drop(window);
    state.pending.lock()
        .map_err(|_| AppError::other("Nie udało się odczytać kolejki menu."))?
        .push(action.into());
    if app.get_webview_window("main").is_none() && action != "quit" {
        crate::show_main_window(app)?;
    }
    Ok(())
}

#[tauri::command]
pub fn menu_ready(app: AppHandle, window: WebviewWindow) -> Result<()> {
    let state = app.state::<MenuState>();
    state.frontend_ready.store(true, Ordering::SeqCst);
    let actions = std::mem::take(&mut *state.pending.lock()
        .map_err(|_| AppError::other("Nie udało się odczytać kolejki menu."))?);
    for action in actions {
        window.emit("menu-action", action).map_err(|error| AppError::other(error.to_string()))?;
    }
    Ok(())
}

pub fn window_destroyed(app: &AppHandle) {
    app.state::<MenuState>().frontend_ready.store(false, Ordering::SeqCst);
}

unsafe extern "C-unwind" fn should_terminate(
    _this: &AnyObject,
    _cmd: Sel,
    _sender: &NSApplication,
) -> NSApplicationTerminateReply {
    if MainThreadMarker::new().is_none() {
        return NSApplicationTerminateReply::TerminateCancel;
    }
    let Some(app) = APP_HANDLE.get() else {
        return NSApplicationTerminateReply::TerminateNow;
    };
    if app.get_webview_window("main").is_none() {
        return NSApplicationTerminateReply::TerminateNow;
    }
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| dispatch(app, "quit")));
    if !matches!(result, Ok(Ok(()))) {
        log::error!("Nie udało się bezpiecznie zlecić zamknięcia mdWriter; zamknięcie zostało zatrzymane.");
    }
    NSApplicationTerminateReply::TerminateCancel
}

/// Tao 0.38 nie udostępnia applicationShouldTerminate:. Dodajemy tylko tę metodę do istniejącej klasy delegata,
/// bez podmieniania delegata i jego pozostałych metod. Jawne app.exit(0) omija to żądanie AppKit.
pub fn install_terminate_handler(app: &AppHandle) -> Result<()> {
    let marker = MainThreadMarker::new().ok_or_else(|| AppError::other(
        "Obsługa zamykania musi być zainstalowana w głównym wątku.",
    ))?;
    let delegate = NSApplication::sharedApplication(marker).delegate().ok_or_else(|| AppError::other(
        "Nie znaleziono delegata aplikacji macOS.",
    ))?;
    let object: &AnyObject = delegate.as_ref();
    let class = object.class();
    if class.name() != c"TaoAppDelegateParent" {
        return Err(AppError::other("Nieznana klasa delegata aplikacji macOS."));
    }
    APP_HANDLE.set(app.clone()).map_err(|_| AppError::other(
        "Obsługa zamykania została już zainstalowana.",
    ))?;
    let implementation: unsafe extern "C-unwind" fn(&AnyObject, Sel, &NSApplication) -> NSApplicationTerminateReply = should_terminate;
    // SAFETY: dodajemy metodę o zgodnej sygnaturze i kodowaniu wyłącznie do istniejącej klasy Tao,
    // której brak applicationShouldTerminate: został sprawdzony dla używanej wersji Tao.
    let added = unsafe {
        class_addMethod(std::ptr::from_ref(class).cast_mut(), sel!(applicationShouldTerminate:),
            std::mem::transmute::<_, Imp>(implementation), c"Q@:@".as_ptr())
    };
    if !added.as_bool() {
        log::warn!("Nie dodano metody zamykania; używana jest bieżąca obsługa zamknięcia systemu.");
    }
    Ok(())
}
