# mdWriter
mdWriter is a Markdown (`.md`) editor for Windows and macOS. You see formatted text as you type: headings, lists, tables, quotes and images. One click switches to plain `.md` text and back.

# mdWriter

![mdWriter](https://raw.githubusercontent.com/ghostcat74-glitch/mdWriter/refs/heads/main/projekt/interfejs.png)


[Polski](#polski) | [English](#english)

## Polski

### Czym jest mdWriter

mdWriter to edytor plików Markdown (`.md`) dla systemów Windows i macOS. Podczas pisania od razu widać sformatowany tekst: nagłówki, listy, tabele, cytaty i obrazy. Jednym kliknięciem można przejść do zwykłego tekstu `.md` i wrócić.

- Belka nad tekstem wstawia typowe elementy Markdown.
- Segregator po lewej stronie porządkuje pliki w kategoriach i podkategoriach (do 3 poziomów w głąb).
- Gotowy dokument można wyeksportować do HTML lub PDF.
- Program ma tryb jasny i ciemny.
- Interfejs jest po polsku i po angielsku. Język zmienisz przyciskiem **PL** / **EN** obok nazwy programu.

### Jak program zapisuje pliki

**Twoje dokumenty** to zwykłe pliki `.md` w kodowaniu UTF-8. Leżą tam, gdzie je zapiszesz, i otworzysz je także w innych programach.

- **Zapisz** (Ctrl+S) zapisuje zmiany w tym samym pliku. Przy nowym dokumencie program zapyta o miejsce i nazwę.
- **Zapisz jako** (Ctrl+Shift+S) zapisuje dokument w wybranym miejscu lub pod inną nazwą.
- Jeśli inny program zmienił plik w międzyczasie, mdWriter zapyta, zanim go nadpisze.

Na Macu użyj **Cmd+S** do zapisywania i **Cmd+Shift+S** dla **Zapisz jako**.

**Kategorie** istnieją tylko w programie. Przeniesienie pliku do innej kategorii nie zmienia jego miejsca na dysku. **Usuń plik** usuwa go tylko z segregatora, a plik na dysku zostaje.

**Niezapisane zmiany** program przechowuje jako szkic i przywraca po ponownym uruchomieniu. Taki plik ma w segregatorze kropkę. Szkic nie trafia do pliku `.md`, dopóki nie użyjesz **Zapisz**.

Segregator, szkice i ustawienia są w pliku:

```text
%APPDATA%\com.mdwriter.desktop\library.json
```

Aby zrobić pełną kopię zapasową, skopiuj swoje pliki `.md` oraz ten plik.

Na Macu segregator i szkice są w:

```text
~/Library/Application Support/com.mdwriter.desktop/library.json
```

Wybrany język interfejsu (**PL** lub **EN**) jest zapisywany w pliku `settings.json` w tym samym katalogu:

```text
~/Library/Application Support/com.mdwriter.desktop/settings.json
```

Pełna kopia na Macu obejmuje pliki `.md`, `library.json` i `settings.json` z tego katalogu. Pliki `.md` pozostają przenośne między Windows i macOS. Program nie przenosi automatycznie ścieżek Windows z literą dysku (np. `C:\...`) na macOS. Jeśli pliku nie ma pod zapisaną ścieżką, wybierz **Wskaż plik** przy komunikacie o błędzie i wskaż jego nowe miejsce. Dla ścieżek pochodzących z Windows, macOS wyświetla instrukcję wskazania lokalizacji na Macu, a nie ścieżkę z literą dysku.

### Instalacja

Potrzebny jest 64-bitowy Windows 10 lub 11.

1. Uruchom `mdWriter_0.3.0_x64-setup.exe`.
2. Jeśli Windows pokaże ostrzeżenie o nieznanym wydawcy, wybierz **Więcej informacji**, a potem **Uruchom mimo to**. Pojawia się ono, bo instalator nie ma podpisu cyfrowego.
3. Wybierz język: **Polski** lub **English**. W tym samym języku uruchomi się program.
4. Postępuj zgodnie z instrukcjami na ekranie.
5. Uruchom mdWriter z menu Start.

Program instaluje się tylko dla bieżącego użytkownika. Korzysta ze składnika Microsoft Edge WebView2, który jest częścią Windows 11. Jeśli go brakuje, instalator pobierze go z internetu.

### Odinstalowanie

Otwórz **Ustawienia > Aplikacje > Zainstalowane aplikacje**, znajdź mdWriter i wybierz **Odinstaluj**. Twoje pliki `.md` zostaną na dysku.

Jeśli podczas odinstalowania zaznaczysz **Usuń też dane aplikacji**, znikną również segregator i niezapisane szkice.

### Instalacja i uruchamianie w macOS

Natywny port jest przeznaczony przede wszystkim dla komputerów Apple Silicon (arm64) i wymaga macOS 11 lub nowszego.

Gotowe pliki dla Apple Silicon znajdują się w katalogu `installer/`:

- `mdWriter_0.3.0_aarch64.dmg` — obraz dysku z aplikacją i skrótem do **Aplikacji**.

Otwórz plik `.dmg`, przenieś `mdWriter.app` do **Aplikacji**, odłącz obraz dysku i uruchom program. Możesz też uruchomić aplikację zbudowaną lokalnie bezpośrednio z jej katalogu `src-tauri/target/release/bundle/macos/`.

Lokalne kompilacje są podpisane jedynie ad-hoc i nie są notaryzowane. macOS może wymagać wyraźnej lokalnej zgody na ich uruchomienie. Dystrybucja na inne Maki bez ostrzeżeń wymaga podpisu Developer ID i notaryzacji przez Apple.

**Sterowanie na Macu:**

- **Cmd+N** — nowy dokument; **Cmd+O** — otwórz plik.
- **Cmd+S** — zapisz; **Cmd+Shift+S** — zapisz jako.
- **Cmd+B**, **Cmd+I**, **Cmd+K** — pogrubienie, kursywa i wstawienie odnośnika.
- **Cmd+Z** — cofnij; **Cmd+Shift+Z** — ponów.
- **Cmd+klik** — otwórz odnośnik.

Okno korzysta z natywnych przycisków macOS (czerwony, żółty i zielony). **Cmd+Q** zamyka program, a **Ctrl+Cmd+F** przełącza pełny ekran.

### Rozwój w macOS

Do budowania potrzebne są:

- Xcode z narzędziami wiersza poleceń; jeśli ich brakuje, uruchom `xcode-select --install`.
- Rust stable **1.92 lub nowszy** (MSRV projektu: 1.92).
- Node.js i npm.

W katalogu głównym projektu zainstaluj zależności i uruchom aplikację Tauri w trybie programistycznym:

```sh
npm ci
npm run dev
```

Aby zbudować pakiet `.app` i obraz `.dmg` dla Apple Silicon:

```sh
npm run build:mac
```

Budowanie tworzy `src-tauri/target/release/bundle/macos/mdWriter.app` oraz plik `mdWriter_0.3.0_aarch64.dmg` w katalogu `src-tauri/target/release/bundle/dmg/`, a następnie kopiuje DMG do `installer/`. Skrypt najpierw buduje `.app` przez Tauri (który automatycznie łączy `src-tauri/tauri.macos.conf.json`), a potem tworzy DMG bez skryptu Findera.

Pozostałe polecenia projektu:

- `npm run build` — dotychczasowe budowanie projektu.
- `npm test` — testy JavaScript.
- `npm run build:windows` — instalator NSIS dla Windows; dotychczasowe zachowanie instalatora pozostaje bez zmian.

---

## English

### What mdWriter is

mdWriter is a Markdown (`.md`) editor for Windows and macOS. You see formatted text as you type: headings, lists, tables, quotes and images. One click switches to plain `.md` text and back.

- The toolbar above the text inserts common Markdown elements.
- The binder on the left organises files into categories and subcategories (up to 3 levels deep).
- Finished documents can be exported to HTML or PDF.
- The app has a light and a dark mode.
- The interface is available in English and Polish. To change the language, use the **EN** / **PL** button next to the app name.

### How the app saves files

**Your documents** are ordinary `.md` files in UTF-8 encoding. They stay wherever you save them, and you can open them in other programs too.

- **Save** (Ctrl+S) saves changes to the same file. For a new document, the app asks for a location and a name.
- **Save as** (Ctrl+Shift+S) saves the document in another location or under another name.
- If another program has changed the file in the meantime, mdWriter asks before overwriting it.

On a Mac, use **Cmd+S** for **Save** and **Cmd+Shift+S** for **Save as**.

**Categories** exist only inside the app. Moving a file to another category does not change its location on disk. **Remove file** removes it only from the binder, and the file stays on disk.

**Unsaved changes** are kept as a draft and restored the next time you start the app. Such a file is marked with a dot in the binder. The draft is not written to the `.md` file until you use **Save**.

The binder, drafts and settings are stored in:

```text
%APPDATA%\com.mdwriter.desktop\library.json
```

To make a full backup, copy your `.md` files and this file.

The binder and drafts on a Mac are stored in:

```text
~/Library/Application Support/com.mdwriter.desktop/library.json
```

The chosen interface language (**EN** or **PL**) is stored in `settings.json` in the same folder:

```text
~/Library/Application Support/com.mdwriter.desktop/settings.json
```

A full backup on a Mac includes your `.md` files, `library.json` and `settings.json` from this folder. Existing `.md` files remain portable between Windows and macOS. The app does not automatically migrate Windows drive-letter paths (such as `C:\...`) to macOS. If a file is missing from its saved location, choose **Locate file** beside the error message and select its new location. For paths originating on Windows, macOS displays relocation guidance instead of presenting a Windows drive-letter path as a Mac location.

### Installation

You need 64-bit Windows 10 or 11.

1. Run `mdWriter_0.3.0_x64-setup.exe`.
2. If Windows warns about an unknown publisher, choose **More info**, then **Run anyway**. The warning appears because the installer is not digitally signed.
3. Choose a language: **English** or **Polski**. The app will start in the same language.
4. Follow the on-screen instructions.
5. Start mdWriter from the Start menu.

The app is installed for the current user only. It uses the Microsoft Edge WebView2 component, which is part of Windows 11. If it is missing, the installer downloads it from the internet.

### Uninstalling

Open **Settings > Apps > Installed apps**, find mdWriter and choose **Uninstall**. Your `.md` files stay on disk.

If you tick **Delete the application data** while uninstalling, the binder and any unsaved drafts are deleted as well.

### Installing and running on macOS

The native macOS port targets Apple Silicon (arm64) first and requires macOS 11 or later.

Ready-made Apple Silicon files are in the `installer/` folder:

- `mdWriter_0.3.0_aarch64.dmg` — disk image containing the app and an **Applications** shortcut.

Open the `.dmg`, drag `mdWriter.app` to **Applications**, eject the disk image and start the app. You can also run a locally built app directly from `src-tauri/target/release/bundle/macos/`.

Local builds are ad-hoc signed and not notarized, so macOS may require explicit local approval before opening the app. Distribution to other Macs without warnings requires Developer ID signing and notarization.

**Mac controls:**

- **Cmd+N** — new document; **Cmd+O** — open a file.
- **Cmd+S** — save; **Cmd+Shift+S** — save as.
- **Cmd+B**, **Cmd+I**, **Cmd+K** — apply bold or italic formatting and insert a link.
- **Cmd+Z** — undo; **Cmd+Shift+Z** — redo.
- **Cmd+click** — open a link.

The window uses native macOS traffic-light controls. **Cmd+Q** quits the app; **Ctrl+Cmd+F** toggles fullscreen.

### macOS development

To build the app, you need:

- Xcode with its command-line tools; if they are missing, run `xcode-select --install`.
- Rust stable **1.92 or newer** (the project MSRV is 1.92).
- Node.js and npm.

From the project root, install dependencies and start the Tauri development app:

```sh
npm ci
npm run dev
```

To build the `.app` and `.dmg` bundles for Apple Silicon:

```sh
npm run build:mac
```

The build creates `src-tauri/target/release/bundle/macos/mdWriter.app` and places `mdWriter_0.3.0_aarch64.dmg` under `src-tauri/target/release/bundle/dmg/`, then copies the DMG into `installer/`. The script first builds the `.app` through Tauri (which automatically merges `src-tauri/tauri.macos.conf.json`), then creates the DMG without Tauri's Finder script.

Other project commands:

- `npm run build` — the existing project build.
- `npm test` — JavaScript tests.
- `npm run build:windows` — the Windows NSIS installer; existing NSIS installer behavior is retained.
