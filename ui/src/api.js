// Połączenie z częścią w Rust.
const { invoke } = window.__TAURI__.core;

export const api = {
  platform: () => invoke('platform'),
  quitApp: () => invoke('quit_app'),
  menuReady: () => invoke('menu_ready'),
  onMenuAction: (handler) => window.__TAURI__.event.listen('menu-action', ({ payload }) => handler(payload)),
  language: () => invoke('language'),
  setLanguage: (language) => invoke('set_language', { language }),
  loadLibrary: () => invoke('load_library'),
  saveLibrary: (library) => invoke('save_library', { library }),
  readDoc: (path) => invoke('read_doc', { path }),
  writeDoc: (path, text, { crlf = false, bom = false, expected = null } = {}) =>
    invoke('write_doc', { path, text, crlf, bom, expected }),
  readImage: (docPath, src) => invoke('read_image', { docPath, src }),
  pickOpen: () => invoke('pick_open'),
  pickSave: (title, name, extension, dirOf) => invoke('pick_save', { title, name, extension, dirOf }),
  openUrl: (url) => invoke('open_url', { url }),
  exportPdf: (path) => invoke('export_pdf', { path }),
};

export const appWindow = window.__TAURI__.window.getCurrentWindow();
