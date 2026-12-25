//! The font families installed on this computer, for choosing one by name.

use std::io;

pub fn installed(app: &tauri::AppHandle) -> io::Result<Vec<String>> {
    Ok(tidy(families(app)?))
}

/// Sorted as people read them, once each, without the ones the system keeps for itself.
fn tidy(names: Vec<String>) -> Vec<String> {
    let mut names: Vec<String> = names
        .into_iter()
        .map(|name| name.trim().to_owned())
        .filter(|name| !name.is_empty() && !name.starts_with(['.', '@']))
        .collect();
    names.sort_by_key(|name| name.to_lowercase());
    names.dedup();
    names
}

#[cfg(target_os = "macos")]
fn families(app: &tauri::AppHandle) -> io::Result<Vec<String>> {
    let (send, receive) = std::sync::mpsc::channel();
    // The font manager answers only on the main thread.
    app.run_on_main_thread(move || {
        let names = objc2::MainThreadMarker::new().map(|main_thread| {
            objc2_app_kit::NSFontManager::sharedFontManager(main_thread)
                .availableFontFamilies()
                .iter()
                .map(|name| name.to_string())
                .collect()
        });
        // The page may have gone away while this waited.
        let _ = send.send(names.unwrap_or_default());
    })
    .map_err(io::Error::other)?;
    receive.recv().map_err(io::Error::other)
}

#[cfg(target_os = "windows")]
fn families(_app: &tauri::AppHandle) -> io::Result<Vec<String>> {
    use std::os::windows::process::CommandExt;
    const NO_WINDOW: u32 = 0x0800_0000;
    let script = "[Console]::OutputEncoding = [Text.Encoding]::UTF8; \
                  Add-Type -AssemblyName System.Drawing; \
                  (New-Object System.Drawing.Text.InstalledFontCollection).Families.Name";
    lines_of(
        std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .creation_flags(NO_WINDOW),
    )
}

#[cfg(target_os = "linux")]
fn families(_app: &tauri::AppHandle) -> io::Result<Vec<String>> {
    let lines = lines_of(std::process::Command::new("fc-list").args([":", "family"]))?;
    Ok(lines.iter().map(|line| first_name(line)).collect())
}

#[cfg(not(target_os = "macos"))]
fn lines_of(command: &mut std::process::Command) -> io::Result<Vec<String>> {
    let output = command.output()?;
    if !output.status.success() {
        return Err(io::Error::other("the system did not list its fonts"));
    }
    let text = String::from_utf8_lossy(&output.stdout);
    Ok(text.lines().map(str::to_owned).collect())
}

/// fc-list gives a family's names in every language, separated by commas, with a backslash before
/// a character that is part of the name.
#[cfg(any(target_os = "linux", test))]
fn first_name(line: &str) -> String {
    let mut name = String::new();
    let mut characters = line.chars();
    while let Some(character) = characters.next() {
        match character {
            ',' => break,
            '\\' => name.extend(characters.next()),
            _ => name.push(character),
        }
    }
    name
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_are_sorted_once_each_without_hidden_ones() {
        let names = ["Menlo", ".SF NS", "avenir", "Menlo", " ", "@Yu Gothic"];
        let names = names.map(str::to_owned).to_vec();
        assert_eq!(tidy(names), ["avenir", "Menlo"]);
    }

    #[test]
    fn linux_names_lose_their_translations_and_escapes() {
        assert_eq!(first_name("Noto Sans CJK JP,ノト"), "Noto Sans CJK JP");
        assert_eq!(first_name("Iosevka\\-Term"), "Iosevka-Term");
    }
}
