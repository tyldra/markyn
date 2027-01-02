//! The Mac menu bar, built from the same command list as the page. Windows and Linux have the
//! command palette instead, so their windows stay free of a menu row.

#[cfg(not(target_os = "macos"))]
pub fn install(_app: &tauri::AppHandle) -> tauri::Result<()> {
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub fn refresh(_app: &tauri::AppHandle) -> tauri::Result<()> {
    Ok(())
}

#[cfg(target_os = "macos")]
pub use mac::{install, refresh};

#[cfg(target_os = "macos")]
mod mac {
    use objc2_app_kit::{NSApplication, NSImage, NSMenu};
    use objc2_foundation::NSString;
    use serde::Deserialize;
    use tauri::menu::{AboutMetadata, Menu, MenuItemBuilder, PredefinedMenuItem, Submenu};
    use tauri::{AppHandle, Emitter, Manager, Wry};

    use crate::customization::Customization;
    use crate::recent::Recent;
    use crate::updates::{self, Updates};
    use crate::{commands, windows};

    #[derive(Deserialize)]
    struct Command {
        id: String,
        title: String,
        menu: String,
        key: String,
        /// The system's picture for it, from SF Symbols.
        symbol: String,
    }

    /// The menus with commands of their own, in order.
    const MENUS: [&str; 7] = [
        "Markyn",
        "File",
        "Edit",
        "Paragraph",
        "Format",
        "Table",
        "View",
    ];

    /// A menu inside File, where its first command stands.
    const EXPORT: &str = "Export";

    /// Starts the id of an entry in Open Recent; its path follows.
    const RECENT: &str = "file.recent:";
    const MOST_RECENT: usize = 10;

    /// Items after which a menu starts a new group.
    const GROUP_ENDS: &[&str] = &[
        "app.checkUpdates",
        "app.palette",
        "app.configFolder",
        "file.quickOpen",
        "file.close",
        "file.saveAll",
        "file.revert",
        "file.exportPlain",
        "file.exportEpub",
        "file.exportTextile",
        "file.exportAgain",
        "file.print",
        "edit.redo",
        "edit.selectAll",
        "paragraph.text",
        "paragraph.heading6",
        "paragraph.taskList",
        "format.math",
        "table.columnRight",
        "table.deleteColumn",
        "view.toggleOutline",
    ];

    pub fn install(app: &AppHandle) -> tauri::Result<()> {
        refresh(app)?;
        app.on_menu_event(|app, event| chosen(app, event.id().as_ref()));
        Ok(())
    }

    /// Builds the menus again, with the shortcuts as they are now.
    pub fn refresh(app: &AppHandle) -> tauri::Result<()> {
        let commands: Vec<Command> = serde_json::from_str(include_str!("../../src/commands.json"))
            .expect("src/commands.json is checked by the tests");
        let keymap = app.state::<Customization>().config().keymap;
        let menu = Menu::new(app)?;
        let mut pictures = vec![
            picture("Markyn", "About Markyn", "info.circle"),
            picture("File", EXPORT, "square.and.arrow.up"),
        ];
        for title in MENUS {
            let submenu = Submenu::new(app, title, true)?;
            if title == "Markyn" {
                let about = AboutMetadata {
                    version: Some(app.package_info().version.to_string()),
                    ..AboutMetadata::default()
                };
                submenu.append(&PredefinedMenuItem::about(app, None, Some(about))?)?;
                submenu.append(&PredefinedMenuItem::separator(app)?)?;
            }
            let mut export = None;
            for command in &commands {
                let menu = if command.menu == title {
                    &submenu
                } else if title == "File" && command.menu == EXPORT {
                    if export.is_none() {
                        let menu = Submenu::new(app, EXPORT, true)?;
                        submenu.append(&menu)?;
                        export = Some(menu);
                    }
                    export.as_ref().expect("it was just made")
                } else {
                    continue;
                };
                match command.id.as_str() {
                    "file.openRecent" => {
                        menu.append(&open_recent(app, command, keymap.get(&command.id))?)?;
                        pictures.push(picture("File", "Open Recent", &command.symbol));
                    }
                    // It stands at the end of Open Recent.
                    "file.clearRecent" => {}
                    _ => {
                        append(app, menu, command, keymap.get(&command.id))?;
                        pictures.push(picture(&command.menu, menu_title(command), &command.symbol));
                    }
                }
                let last = matches!(command.id.as_str(), "file.exportAgain");
                if GROUP_ENDS.contains(&command.id.as_str()) {
                    let ended = if last { &submenu } else { menu };
                    ended.append(&PredefinedMenuItem::separator(app)?)?;
                }
            }
            if title == "Markyn" {
                submenu.append_items(&[
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::hide(app, None)?,
                    &PredefinedMenuItem::hide_others(app, None)?,
                    &PredefinedMenuItem::show_all(app, None)?,
                    &PredefinedMenuItem::separator(app)?,
                    &MenuItemBuilder::with_id("app.quit", "Quit Markyn")
                        .accelerator("Cmd+Q")
                        .build(app)?,
                ])?;
            }
            if title == "View" {
                submenu.append(&PredefinedMenuItem::fullscreen(app, None)?)?;
            }
            menu.append(&submenu)?;
        }
        let window = Submenu::new(app, "Window", true)?;
        window.append_items(&[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::maximize(app, None)?,
        ])?;
        menu.append(&window)?;
        app.set_menu(menu)?;
        app.run_on_main_thread(move || draw(&pictures))
    }

    /// The menu, the item and its symbol, by the titles they show.
    type Picture = (String, String, String);

    fn picture(menu: &str, item: &str, symbol: &str) -> Picture {
        (menu.to_owned(), item.to_owned(), symbol.to_owned())
    }

    /// The menu library only takes bitmaps, which keep one color in dark menus and under the
    /// pointer. The system's symbols follow the text beside them.
    fn draw(pictures: &[Picture]) {
        let Some(main_thread) = objc2::MainThreadMarker::new() else {
            return;
        };
        let Some(bar) = NSApplication::sharedApplication(main_thread).mainMenu() else {
            return;
        };
        for item in bar.itemArray() {
            if let Some(menu) = item.submenu() {
                draw_menu(&menu, pictures);
            }
        }
    }

    fn draw_menu(menu: &NSMenu, pictures: &[Picture]) {
        let name = menu.title().to_string();
        for item in menu.itemArray() {
            if let Some(submenu) = item.submenu() {
                draw_menu(&submenu, pictures);
            }
            let title = item.title().to_string();
            let found = pictures
                .iter()
                .find(|(menu, item, _)| *menu == name && *item == title);
            if let Some((.., symbol)) = found {
                let image = NSImage::imageWithSystemSymbolName_accessibilityDescription(
                    &NSString::from_str(symbol),
                    None,
                );
                item.setImage(image.as_deref());
            }
        }
    }

    /// Macs call the file browser by its name.
    fn menu_title(command: &Command) -> &str {
        match command.id.as_str() {
            "file.reveal" => "Show in Finder",
            _ => &command.title,
        }
    }

    fn open_recent(
        app: &AppHandle,
        command: &Command,
        key: Option<&String>,
    ) -> tauri::Result<Submenu<Wry>> {
        let menu = Submenu::new(app, "Open Recent", true)?;
        let items = app.state::<Recent>().list();
        for item in items.iter().take(MOST_RECENT) {
            let name = item.path.file_name().unwrap_or(item.path.as_os_str());
            let id = format!("{RECENT}{}", item.path.display());
            // An ampersand marks a key in menus elsewhere, so it is written twice.
            let name = name.to_string_lossy().replace('&', "&&");
            menu.append(&MenuItemBuilder::with_id(id, name).build(app)?)?;
        }
        if !items.is_empty() {
            menu.append(&PredefinedMenuItem::separator(app)?)?;
        }
        let search = MenuItemBuilder::with_id(&command.id, "Search Recent…");
        let keys = accelerator(key.unwrap_or(&command.key));
        let search = match keys {
            Some(keys) => search.accelerator(keys),
            None => search,
        };
        menu.append(&search.build(app)?)?;
        let clear = MenuItemBuilder::with_id("file.clearRecent", "Clear Menu");
        menu.append(&clear.enabled(!items.is_empty()).build(app)?)?;
        Ok(menu)
    }

    fn append(
        app: &AppHandle,
        submenu: &Submenu<Wry>,
        command: &Command,
        key: Option<&String>,
    ) -> tauri::Result<()> {
        match command.id.as_str() {
            "edit.cut" => return submenu.append(&PredefinedMenuItem::cut(app, None)?),
            "edit.copy" => return submenu.append(&PredefinedMenuItem::copy(app, None)?),
            "edit.paste" => return submenu.append(&PredefinedMenuItem::paste(app, None)?),
            "edit.selectAll" => {
                return submenu.append(&PredefinedMenuItem::select_all(app, None)?);
            }
            _ => {}
        }
        let item = || MenuItemBuilder::with_id(&command.id, menu_title(command));
        let accelerator = accelerator(key.unwrap_or(&command.key));
        // A key the menu cannot show still works in the page.
        let built = accelerator.and_then(|keys| item().accelerator(keys).build(app).ok());
        match built {
            Some(built) => submenu.append(&built),
            None => submenu.append(&item().build(app)?),
        }
    }

    /// `Mod-Shift-p` as the menu library writes it: `CmdOrCtrl+Shift+p`.
    fn accelerator(key: &str) -> Option<String> {
        let (modifiers, last) = match key.strip_suffix("--") {
            Some(modifiers) => (modifiers, "-"),
            None => key.rsplit_once('-').unwrap_or(("", key)),
        };
        if last.is_empty() {
            return None;
        }
        let parts = modifiers.split('-').filter(|part| !part.is_empty());
        let parts = parts.map(|part| if part == "Mod" { "CmdOrCtrl" } else { part });
        Some(parts.chain([last]).collect::<Vec<_>>().join("+"))
    }

    fn chosen(app: &AppHandle, id: &str) {
        let windows = app.webview_windows();
        if id == "app.quit" {
            quit(app);
            return;
        }
        if let Some(window) = windows
            .values()
            .find(|window| window.is_focused().unwrap_or(false))
        {
            // A window that just closed has nothing left to run the command on.
            let _ = app.emit_to(window.label(), "command", id);
            return;
        }
        let app = app.clone();
        if let Some(path) = id.strip_prefix(RECENT) {
            windows::open(&app, Some(path.into()));
            return;
        }
        match id {
            "file.new" => {
                windows::open(&app, None);
            }
            "file.open" => {
                tauri::async_runtime::spawn_blocking(move || commands::choose_and_open(&app));
            }
            "file.clearRecent" => {
                // The list stays when it cannot be written, which the menu shows.
                let _ = app.state::<Recent>().clear();
                let _ = refresh(&app);
            }
            _ => {}
        }
    }

    fn quit(app: &AppHandle) {
        if app.webview_windows().is_empty() {
            // No window is left whose closing would put a downloaded version in place.
            if app.state::<Updates>().is_ready() {
                let app = app.clone();
                tauri::async_runtime::spawn_blocking(move || updates::finish(&app, false));
            } else {
                app.exit(0);
            }
            return;
        }
        app.state::<crate::documents::Quitting>().begin();
        windows::close_all(app);
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn keys_become_menu_accelerators() {
            assert_eq!(
                accelerator("Mod-Shift-p").as_deref(),
                Some("CmdOrCtrl+Shift+p")
            );
            assert_eq!(accelerator("Mod-Alt--").as_deref(), Some("CmdOrCtrl+Alt+-"));
            assert_eq!(accelerator("F8").as_deref(), Some("F8"));
            assert_eq!(accelerator(""), None);
        }

        #[test]
        fn every_command_has_a_menu() {
            let commands: Vec<Command> =
                serde_json::from_str(include_str!("../../src/commands.json")).unwrap();
            for command in commands {
                let menu = command.menu.as_str();
                assert!(MENUS.contains(&menu) || menu == EXPORT, "{}", command.id);
                let drawn = NSImage::imageWithSystemSymbolName_accessibilityDescription(
                    &NSString::from_str(&command.symbol),
                    None,
                );
                let hidden = command.id == "file.clearRecent";
                assert!(hidden || drawn.is_some(), "{}", command.id);
            }
        }
    }
}
