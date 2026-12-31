//! Eksport zawartości strony do PDF: WebView2 na Windows i druk WebKit na macOS.

use std::path::PathBuf;

use tauri::WebviewWindow;

use crate::error::{AppError, Result};

#[tauri::command(async)]
pub fn export_pdf(window: WebviewWindow, path: PathBuf) -> Result<()> {
    #[cfg(target_os = "windows")]
    {
        windows::export(window, path)
    }
    #[cfg(target_os = "macos")]
    {
        macos::export(window, path)
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let _ = (window, path);
        Err(AppError::other("Eksport PDF jest dostępny w wersjach dla Windows i macOS."))
    }
}

#[cfg(target_os = "windows")]
mod windows {
    use super::*;

    use std::{sync::mpsc, time::Duration};
    use webview2_com::{
        CoTaskMemPWSTR, Microsoft::Web::WebView2::Win32::ICoreWebView2_7, PrintToPdfCompletedHandler,
    };
    use windows_core_webview::Interface;
    use crate::lang::tr;

    pub fn export(window: WebviewWindow, path: PathBuf) -> Result<()> {
        let (tx, rx) = mpsc::channel::<std::result::Result<bool, String>>();
        let target = path.to_string_lossy().into_owned();
        window
            .with_webview(move |webview| {
                let done = tx.clone();
                let handler = PrintToPdfCompletedHandler::create(Box::new(move |status, ok| {
                    let _ = done.send(status.map(|()| ok).map_err(|e| e.to_string()));
                    Ok(())
                }));
                let target = CoTaskMemPWSTR::from(target.as_str());
                // SAFETY: with_webview wykonuje się w wątku interfejsu, a ścieżka żyje do końca wywołania.
                let started = unsafe {
                    webview
                        .controller()
                        .CoreWebView2()
                        .and_then(|core| core.cast::<ICoreWebView2_7>())
                        .and_then(|core| core.PrintToPdf(*target.as_ref().as_pcwstr(), None, &handler))
                };
                if let Err(e) = started {
                    let _ = tx.send(Err(e.to_string()));
                }
            })
            .map_err(|e| AppError::other(e.to_string()))?;
        match rx.recv_timeout(Duration::from_secs(60)) {
            Ok(Ok(true)) => Ok(()),
            Ok(Ok(false)) => Err(AppError::other(tr(
                "Nie udało się zapisać PDF. Sprawdź, czy plik nie jest otwarty w innym programie.",
                "Could not save the PDF. Check whether the file is open in another program.",
            ))),
            Ok(Err(message)) => Err(AppError::other(message)),
            Err(_) => Err(AppError::other(tr("Tworzenie PDF trwało zbyt długo.", "Creating the PDF took too long."))),
        }
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;

    use std::{
        fs,
        sync::mpsc,
        time::{Duration, Instant},
    };
    use objc2::{
        runtime::{AnyObject, ProtocolObject},
        MainThreadMarker,
    };
    use objc2_app_kit::{NSPaperOrientation, NSPrintInfo, NSPrintJobSavingURL, NSPrintSaveJob};
    use objc2_foundation::NSURL;
    use objc2_web_kit::WKWebView;
    use crate::lang::tr;

    fn wait_for_pdf(path: &PathBuf) -> Result<()> {
        let deadline = Instant::now() + Duration::from_secs(60);
        let mut last_size = 0_u64;
        let mut stable_reads = 0_u8;
        while Instant::now() < deadline {
            if let Ok(metadata) = fs::metadata(path) {
                let size = metadata.len();
                if size > 0 {
                    if size == last_size {
                        stable_reads += 1;
                        // Print operacja zapisuje plik na końcu; stabilny rozmiar przez kilka odczytów
                        // chroni przed odczytaniem częściowo zapisanego PDF.
                        if stable_reads >= 4 {
                            return Ok(());
                        }
                    } else {
                        last_size = size;
                        stable_reads = 0;
                    }
                }
            }
            std::thread::sleep(Duration::from_millis(150));
        }
        Err(AppError::other(tr("Tworzenie PDF trwało zbyt długo.", "Creating the PDF took too long.")))
    }

    pub fn export(window: WebviewWindow, path: PathBuf) -> Result<()> {
        // Nie pozwól, aby oczekiwanie na nowy plik zobaczyło PDF z poprzedniego eksportu.
        let _ = fs::remove_file(&path);
        let webview_path = path.clone();
        let (started_tx, started_rx) = mpsc::channel::<Result<()>>();

        window.with_webview(move |webview| {
            let result = (|| -> Result<()> {
                let marker = MainThreadMarker::new().ok_or_else(|| AppError::other(
                    "Eksport PDF musi rozpocząć się w wątku interfejsu.",
                ))?;
                // SAFETY: Tauri przekazuje wskaźnik do żywego WKWebView w głównym wątku interfejsu.
                let native: &WKWebView = unsafe { &*webview.inner().cast() };
                let url = NSURL::from_file_path(&webview_path).ok_or_else(|| AppError::other(
                    "Nieprawidłowa ścieżka zapisu PDF.",
                ))?;
                let info = NSPrintInfo::new();
                // SAFETY: stała AppKit jest tylko odczytywana i wskazuje istniejący tryb zapisu.
                info.setJobDisposition(unsafe { NSPrintSaveJob });
                let url_object: &AnyObject = url.as_ref();
                // SAFETY: słownik ustawień należy do nowego NSPrintInfo i jest używany tylko w głównym wątku.
                unsafe {
                    info.dictionary().setObject_forKey(url_object, ProtocolObject::from_ref(NSPrintJobSavingURL));
                }
                // A4 i 18 mm. Na starszym WebKit marginesy AppKit są potrzebne jako uzupełnienie CSS @page.
                info.setPaperSize(objc2_foundation::NSSize::new(595.28, 841.89));
                info.setOrientation(NSPaperOrientation::Portrait);
                info.setTopMargin(51.0236);
                info.setBottomMargin(51.0236);
                info.setLeftMargin(51.0236);
                info.setRightMargin(51.0236);

                // SAFETY: obiekt WebView i ustawienia są ważne podczas wywołania. Modalna operacja
                // z ukrytymi panelami jest tym samym podejściem, którego używa Tauri/wry na macOS.
                let operation = unsafe { native.printOperationWithPrintInfo(&info) };
                operation.setShowsPrintPanel(false);
                operation.setShowsProgressPanel(false);
                operation.setCanSpawnSeparateThread(true);
                let ns_window = native.window().ok_or_else(|| AppError::other(
                    "Nie znaleziono okna potrzebnego do wydruku PDF.",
                ))?;
                unsafe {
                    operation.runOperationModalForWindow_delegate_didRunSelector_contextInfo(
                        &ns_window,
                        None,
                        None,
                        std::ptr::null_mut(),
                    );
                }
                let _ = marker;
                Ok(())
            })();
            let _ = started_tx.send(result);
        }).map_err(|error| AppError::other(error.to_string()))?;

        started_rx.recv_timeout(Duration::from_secs(5))
            .map_err(|_| AppError::other(tr("Nie udało się uruchomić eksportu PDF.", "Could not start PDF export.")))??;
        wait_for_pdf(&path)
    }
}
