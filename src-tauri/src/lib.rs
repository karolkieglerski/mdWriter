mod dialogs;
mod document;
mod error;
mod lang;
mod library;
#[cfg(target_os = "macos")]
mod menu;
mod pdf;
mod settings;

use tauri::Manager;

#[tauri::command]
fn platform() -> &'static str {
    std::env::consts::OS
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    // Wywołuje go interfejs dopiero po zapisaniu szkiców.
    app.exit(0);
}

#[cfg(target_os = "macos")]
pub fn show_main_window(app: &tauri::AppHandle) -> error::Result<()> {
    use error::AppError;
    let window = match app.get_webview_window("main") {
        Some(window) => window,
        None => {
            let configuration = app.config().app.windows.iter()
                .find(|configuration| configuration.label == "main")
                .cloned()
                .ok_or_else(|| AppError::other("Nie znaleziono konfiguracji głównego okna."))?;
            tauri::WebviewWindowBuilder::from_config(app, &configuration)
                .map_err(|error| AppError::other(error.to_string()))?
                .build()
                .map_err(|error| AppError::other(error.to_string()))?
        }
    };
    let _ = window.unminimize();
    window.show().map_err(|error| AppError::other(error.to_string()))?;
    let _ = window.set_focus();
    Ok(())
}

pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
        // Drugie uruchomienie pokazuje istniejące okno, żeby dwa programy nie nadpisywały segregatora.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            #[cfg(target_os = "macos")]
            let _ = show_main_window(app);
            #[cfg(not(target_os = "macos"))]
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            #[cfg(target_os = "macos")]
            {
                app.manage(menu::MenuState::default());
                menu::install(app.handle())?;
                if let Err(error) = menu::install_terminate_handler(app.handle()) {
                    log::warn!("Obsługa Dock Quit: {}", error.message);
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            #[cfg(target_os = "macos")]
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                menu::window_destroyed(window.app_handle());
            }
        })
        .invoke_handler(tauri::generate_handler![
            platform,
            quit_app,
            #[cfg(target_os = "macos")]
            menu::menu_ready,
            lang::language,
            lang::set_language,
            library::load_library,
            library::save_library,
            document::read_doc,
            document::write_doc,
            document::read_image,
            dialogs::pick_open,
            dialogs::pick_save,
            dialogs::open_url,
            pdf::export_pdf,
        ]);
    let app = builder.build(tauri::generate_context!()).expect("nie udało się uruchomić mdWriter");
    app.run(|app, event| {
        #[cfg(target_os = "macos")]
        match event {
            // Na Macu zamknięcie dokumentu nie musi kończyć programu, ale jawne Zakończ ma zadziałać.
            tauri::RunEvent::ExitRequested { code: None, api, .. } => api.prevent_exit(),
            tauri::RunEvent::Reopen { .. } => {
                if let Err(error) = show_main_window(app) {
                    log::error!("nie udało się otworzyć okna: {}", error.message);
                }
            }
            _ => {}
        }
    });
}
